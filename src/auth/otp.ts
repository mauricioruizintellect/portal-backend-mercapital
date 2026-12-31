import {
  ForbiddenException,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { Config } from '../config';
import { audit, Database } from '../database';
import { Mail } from '../mail/mail';
import { Sessions, Client } from '../sessions/sessions';
import { digest, mac, otp, passwordOptions, token } from './credentials';
import { Limits } from './limits';

@Injectable()
export class OtpLogin implements OnModuleInit {
  private dummyHash!: string;
  constructor(
    private readonly db: Database,
    private readonly config: Config,
    private readonly mail: Mail,
    private readonly limits: Limits,
    private readonly sessions: Sessions,
  ) {}
  async onModuleInit() {
    this.dummyHash = await argon2.hash(token(), passwordOptions);
  }
  private codeHash(challenge: string, code: string) {
    return mac(this.config.secret, challenge, code);
  }

  async login(email: string, password: string, client: Client, ip: string) {
    await this.limits.check('login', 'ip', ip);
    await this.limits.check('login', 'account', email);
    const found = await this.db.pool.query(
      'SELECT id,password_hash,otp_enabled FROM users WHERE email=$1 AND active',
      [email],
    );
    const user = found.rows[0];
    const matches = await argon2.verify(user?.password_hash ?? this.dummyHash, password);
    if (!matches || !user?.password_hash) {
      await audit(this.db.pool, 'login.denied', user?.id);
      throw new UnauthorizedException();
    }
    return this.db.transaction(async (c) => {
      const valid = await c.query(
        'SELECT id,otp_enabled FROM users WHERE id=$1 AND active AND password_hash=$2 FOR UPDATE',
        [user.id, user.password_hash],
      );
      if (!valid.rowCount) throw new UnauthorizedException();
      if (argon2.needsRehash(user.password_hash, passwordOptions)) {
        await c.query('UPDATE users SET password_hash=$1 WHERE id=$2', [
          await argon2.hash(password, passwordOptions),
          user.id,
        ]);
      }
      if (!valid.rows[0].otp_enabled) {
        await audit(c, 'session.created', user.id);
        return {
          authenticated: true as const,
          tokens: await this.sessions.issue(c, user.id, client),
        };
      }
      const challenge = token();
      const code = otp();
      await c.query('DELETE FROM otp_challenges WHERE user_id=$1', [user.id]);
      await c.query(
        `INSERT INTO otp_challenges(user_id,digest,code_mac,client,expires_at)
        VALUES ($1,$2,$3,$4,now()+interval '5 minutes')`,
        [user.id, digest(challenge), this.codeHash(challenge, code), client],
      );
      await this.mail.send(email, 'otp', code);
      await audit(c, 'otp.issued', user.id);
      return { authenticated: false as const, challenge, expiresIn: 300 };
    });
  }

  private async owner(challenge: string, action: string, ip: string) {
    await this.limits.check(action, 'ip', ip);
    const result = await this.db.pool.query('SELECT user_id FROM otp_challenges WHERE digest=$1', [
      digest(challenge),
    ]);
    const user: string | undefined = result.rows[0]?.user_id;
    if (!user) throw new UnauthorizedException();
    await this.limits.check(action, 'account', user);
    return user;
  }

  async resend(challenge: string, ip: string) {
    const user = await this.owner(challenge, 'resend', ip);
    return this.db.transaction(async (c) => {
      const found = await c.query('SELECT email FROM users WHERE id=$1 AND active FOR UPDATE', [
        user,
      ]);
      const previous = await c.query('SELECT code_mac FROM otp_challenges WHERE digest=$1', [
        digest(challenge),
      ]);
      if (!previous.rowCount) throw new UnauthorizedException();
      let code = otp();
      while (previous.rows[0].code_mac.equals(this.codeHash(challenge, code))) code = otp();
      const replacement = token();
      const updated = await c.query(
        `UPDATE otp_challenges SET digest=$2,code_mac=$3,attempts=0,
        expires_at=least(now()+interval '5 minutes',deadline) WHERE digest=$1 AND deadline>clock_timestamp() AND attempts<5`,
        [digest(challenge), digest(replacement), this.codeHash(replacement, code)],
      );
      if (!found.rowCount || !updated.rowCount) throw new UnauthorizedException();
      await this.mail.send(found.rows[0].email, 'otp', code);
      await audit(c, 'otp.resent', user);
      return { challenge: replacement };
    });
  }

  async verify(challenge: string, code: string, ip: string, webOriginAllowed: boolean) {
    const user = await this.owner(challenge, 'verify', ip);
    const result = await this.db.transaction(async (c) => {
      const found = await c.query('SELECT id FROM users WHERE id=$1 AND active FOR UPDATE', [user]);
      if (!found.rowCount) return null;
      if (!webOriginAllowed) {
        const web = await c.query("SELECT 1 FROM otp_challenges WHERE digest=$1 AND client='web'", [
          digest(challenge),
        ]);
        if (web.rowCount) throw new ForbiddenException('ORIGIN_DENIED');
      }
      const consumed = await c.query(
        `DELETE FROM otp_challenges WHERE digest=$1 AND code_mac=$2
        AND attempts<5 AND expires_at>clock_timestamp() RETURNING client`,
        [digest(challenge), this.codeHash(challenge, code)],
      );
      if (!consumed.rowCount) {
        await c.query(
          'UPDATE otp_challenges SET attempts=attempts+1 WHERE digest=$1 AND attempts<5',
          [digest(challenge)],
        );
        await audit(c, 'otp.denied', user);
        return null;
      }
      const client: Client = consumed.rows[0].client;
      await audit(c, 'session.created', user);
      return { client, tokens: await this.sessions.issue(c, user, client) };
    });
    if (!result) throw new UnauthorizedException();
    return result;
  }
}
