import {
  ConflictException,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PoolClient } from 'pg';
import { audit, Database } from '../database';
import { Mail } from '../mail/mail';
import { digest, passwordOptions, token } from './credentials';
import { Limits } from './limits';
import { linkAccount } from '../authorization/links';
import { ActivationCatalog } from '../activation/catalog';

@Injectable()
export class Passwords implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  constructor(
    private readonly db: Database,
    private readonly mail: Mail,
    private readonly limits: Limits,
    private readonly catalog: ActivationCatalog,
  ) {}
  onModuleInit() {
    this.timer = setInterval(() => {
      this.running ??= this.deliverRecovery()
        .catch(() => console.error(JSON.stringify({ event: 'recovery.delivery_failed' })))
        .finally(() => {
          this.running = undefined;
        });
    }, 1000).unref();
  }
  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }

  private async sendToken(
    c: PoolClient,
    user: string,
    email: string,
    purpose: 'invite' | 'recover',
  ) {
    const raw = token();
    await c.query(
      `INSERT INTO password_tokens(digest,user_id,purpose,expires_at) VALUES ($1,$2,$3,now()+interval '30 minutes')
      ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest,purpose=excluded.purpose,expires_at=excluded.expires_at`,
      [digest(raw), user, purpose],
    );
    await this.mail.send(email, purpose, raw);
    await audit(c, 'password.' + purpose + '_sent', user);
  }

  async invite(email: string, account: string) {
    await this.db.transaction(async (c) => {
      const found = await c.query(
        `INSERT INTO users(email) VALUES ($1) ON CONFLICT(email) DO UPDATE SET email=excluded.email
        WHERE users.active AND users.role='client' AND users.password_hash IS NULL RETURNING id`,
        [email],
      );
      if (!found.rowCount) throw new ConflictException();
      const user = found.rows[0].id;
      await linkAccount(c, user, account);
      await this.sendToken(c, user, email, 'invite');
    });
  }

  // Solo la CLI de confianza invoca este alta; ninguna ruta admite elegir el perfil.
  async inviteAdmin(email: string) {
    await this.db.transaction(async (c) => {
      const found = await c.query(
        `INSERT INTO users(email,role) VALUES ($1,'admin')
        ON CONFLICT(email) DO UPDATE SET email=excluded.email
        WHERE users.role='admin' AND users.active AND users.password_hash IS NULL RETURNING id`,
        [email],
      );
      if (!found.rowCount) throw new ConflictException('ROLE_CONFLICT');
      await this.sendToken(c, found.rows[0].id, email, 'invite');
      await audit(c, 'admin.invited', found.rows[0].id);
    });
  }

  async bootstrapAdmin(email: string) {
    await this.db.transaction(async (c) => {
      const found = await c.query(
        'SELECT id,role,active,password_hash FROM users WHERE email=$1 FOR UPDATE',
        [email],
      );
      const user = found.rows[0];
      if (!user || user.role !== 'client' || !user.active || !user.password_hash)
        throw new ConflictException('BOOTSTRAP_ADMIN_NOT_ALLOWED');
      await c.query('DELETE FROM account_links WHERE user_id=$1', [user.id]);
      await c.query("UPDATE users SET role='admin',otp_enabled=false WHERE id=$1", [user.id]);
      await audit(c, 'admin.bootstrapped', user.id);
      await audit(c, 'otp.disabled', user.id);
    });
  }

  async setAdminOtp(email: string, enabled: boolean) {
    await this.db.transaction(async (c) => {
      const updated = await c.query(
        "UPDATE users SET otp_enabled=$2 WHERE email=$1 AND active AND role='admin' RETURNING id",
        [email, enabled],
      );
      if (!updated.rowCount) throw new ConflictException('ADMIN_NOT_FOUND');
      await audit(c, enabled ? 'otp.enabled' : 'otp.disabled', updated.rows[0].id);
    });
  }

  async recover(email: string, ip: string) {
    await this.limits.check('recover', 'ip', ip);
    await this.limits.check('recover', 'account', email);
    await this.db.pool.query(
      `INSERT INTO recovery_queue(user_id) SELECT id FROM users
      WHERE email=$1 AND active AND password_hash IS NOT NULL ON CONFLICT DO NOTHING`,
      [email],
    );
  }

  async deliverRecovery() {
    await this.db.transaction(async (c) => {
      const found =
        await c.query(`SELECT u.id,u.email,q.requested_at>now()-interval '10 minutes' AS fresh
        FROM recovery_queue q JOIN users u ON u.id=q.user_id ORDER BY q.requested_at LIMIT 1 FOR UPDATE OF u,q SKIP LOCKED`);
      const user = found.rows[0];
      if (!user) return;
      await c.query('DELETE FROM recovery_queue WHERE user_id=$1', [user.id]);
      const valid = await c.query(
        'SELECT id FROM users WHERE id=$1 AND active AND password_hash IS NOT NULL',
        [user.id],
      );
      if (!valid.rowCount || !user.fresh) return;
      await c.query('SAVEPOINT delivery');
      try {
        await this.sendToken(c, user.id, user.email, 'recover');
      } catch {
        await c.query('ROLLBACK TO SAVEPOINT delivery');
        await audit(c, 'password.recovery_delivery_failed', user.id);
      }
    });
  }

  private async replace(c: PoolClient, user: string, password: string) {
    await c.query('UPDATE users SET password_hash=$1 WHERE id=$2', [
      await argon2.hash(password, passwordOptions),
      user,
    ]);
    await c.query('DELETE FROM password_tokens WHERE user_id=$1', [user]);
    await c.query('DELETE FROM recovery_queue WHERE user_id=$1', [user]);
    await c.query('DELETE FROM otp_challenges WHERE user_id=$1', [user]);
    await c.query('UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [
      user,
    ]);
    await audit(c, 'password.changed', user);
  }

  private async redeemActivation(raw: string, password: string): Promise<boolean> {
    const hash = digest(raw);
    const found = await this.db.pool.query(
      `SELECT id,user_id,account_id,account_type,email FROM client_invitations WHERE token_digest=$1 AND expires_at>clock_timestamp()
       AND status IN ('sending','sent','unconfirmed')`,
      [hash],
    );
    const invitation = found.rows[0];
    if (!invitation) return false;
    const account = (await this.catalog.resolve([invitation.account_id]))[0];
    if (!account || account.email !== invitation.email || account.type !== invitation.account_type)
      throw new UnauthorizedException();
    await this.db.transaction(async (client) => {
      const user = (
        await client.query(
          `SELECT id FROM users WHERE id=$1 AND active AND role='client' AND email=$2
         AND password_hash IS NULL FOR UPDATE`,
          [invitation.user_id, invitation.email],
        )
      ).rows[0];
      if (!user) throw new UnauthorizedException();
      const accepted = await client.query(
        `UPDATE client_invitations SET status='accepted',token_digest=NULL,expires_at=NULL,
         accepted_at=now(),updated_at=now()
         WHERE id=$1 AND token_digest=$2 AND expires_at>clock_timestamp()
         AND status IN ('sending','sent','unconfirmed') RETURNING account_id`,
        [invitation.id, hash],
      );
      if (!accepted.rowCount) throw new UnauthorizedException();
      await linkAccount(client, user.id, accepted.rows[0].account_id);
      await this.replace(client, user.id, password);
      await audit(client, 'activation.accepted', user.id);
    });
    return true;
  }

  async redeem(raw: string, purpose: 'invite' | 'recover', password: string, ip: string) {
    await this.limits.check('redeem', 'ip', ip);
    if (purpose === 'invite' && (await this.redeemActivation(raw, password))) return;
    await this.db.transaction(async (c) => {
      const found = await c.query(
        `SELECT u.id FROM users u JOIN password_tokens t ON t.user_id=u.id
        WHERE t.digest=$1 AND u.active FOR UPDATE OF u`,
        [digest(raw)],
      );
      const used = await c.query(
        'DELETE FROM password_tokens WHERE digest=$1 AND purpose=$2 AND expires_at>clock_timestamp() RETURNING user_id',
        [digest(raw), purpose],
      );
      if (!found.rowCount || !used.rowCount) throw new UnauthorizedException();
      await this.replace(c, used.rows[0].user_id, password);
    });
  }

  async change(user: string, current: string, password: string, ip: string) {
    await this.limits.check('change', 'ip', ip);
    await this.limits.check('change', 'account', user);
    await this.db.transaction(async (c) => {
      const found = await c.query(
        'SELECT password_hash FROM users WHERE id=$1 AND active FOR UPDATE',
        [user],
      );
      if (!found.rowCount || !(await argon2.verify(found.rows[0].password_hash, current)))
        throw new UnauthorizedException();
      await this.replace(c, user, password);
    });
  }
}
