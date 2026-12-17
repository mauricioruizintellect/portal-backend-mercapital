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

@Injectable()
export class Passwords implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  constructor(
    private readonly db: Database,
    private readonly mail: Mail,
    private readonly limits: Limits,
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

  async redeem(raw: string, purpose: 'invite' | 'recover', password: string, ip: string) {
    await this.limits.check('redeem', 'ip', ip);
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
