import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { audit, Database } from '../database';
import { digest, token } from '../auth/credentials';

export type Client = 'web' | 'android';
export type Role = 'admin' | 'client';
export interface Identity {
  role: Role;
  email: string;
  user_id: string;
  session_id: string;
  client: Client;
}
export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

@Injectable()
export class Sessions {
  constructor(private readonly db: Database) {}

  private async refreshToken(c: PoolClient, session: string) {
    const raw = token();
    await c.query('INSERT INTO refresh_tokens(session_id,digest) VALUES ($1,$2)', [
      session,
      digest(raw),
    ]);
    return raw;
  }

  async issue(c: PoolClient, user: string, client: Client): Promise<Tokens> {
    const accessToken = token();
    const result = await c.query(
      `INSERT INTO sessions(user_id,client,access_digest,access_until,expires_at)
      VALUES ($1,$2,$3,now()+interval '10 minutes',now()+interval '30 days') RETURNING id`,
      [user, client, digest(accessToken)],
    );
    return {
      accessToken,
      refreshToken: await this.refreshToken(c, result.rows[0].id),
      expiresIn: 600,
    };
  }

  async authenticate(raw: string, client: Client): Promise<Identity> {
    const result = await this.db.pool.query<Identity>(
      `SELECT s.id AS session_id,s.user_id,s.client,u.role,u.email FROM sessions s
      JOIN users u ON u.id=s.user_id WHERE s.access_digest=$1 AND s.client=$2 AND u.active
      AND s.revoked_at IS NULL AND least(s.access_until,s.expires_at)>now()`,
      [digest(raw), client],
    );
    if (!result.rows[0]) throw new UnauthorizedException();
    return result.rows[0];
  }

  async rotate(raw: string, client: Client): Promise<Tokens> {
    const hash = digest(raw);
    const result = await this.db.transaction(async (c) => {
      const lookup = await c.query(
        `SELECT s.id,s.user_id FROM refresh_tokens r JOIN sessions s ON s.id=r.session_id
        WHERE r.digest=$1 AND s.client=$2`,
        [hash, client],
      );
      const session = lookup.rows[0];
      if (!session) return null;
      // Orden de locks común con cambios de contraseña y desactivaciones.
      const user = await c.query('SELECT id FROM users WHERE id=$1 AND active FOR UPDATE', [
        session.user_id,
      ]);
      if (!user.rowCount) return null;
      const valid = await c.query(
        'SELECT id FROM sessions WHERE id=$1 AND revoked_at IS NULL AND expires_at>now() FOR UPDATE',
        [session.id],
      );
      if (!valid.rowCount) return null;
      const used = await c.query(
        'UPDATE refresh_tokens SET used_at=now() WHERE digest=$1 AND used_at IS NULL',
        [hash],
      );
      if (!used.rowCount) {
        await c.query('UPDATE sessions SET revoked_at=now() WHERE id=$1', [session.id]);
        await audit(c, 'session.refresh_reuse', session.user_id);
        return null; // La revocación debe confirmarse antes de devolver 401.
      }
      const accessToken = token();
      await c.query(
        "UPDATE sessions SET access_digest=$1,access_until=now()+interval '10 minutes' WHERE id=$2",
        [digest(accessToken), session.id],
      );
      await audit(c, 'session.rotated', session.user_id);
      return { accessToken, refreshToken: await this.refreshToken(c, session.id), expiresIn: 600 };
    });
    if (!result) throw new UnauthorizedException();
    return result;
  }

  async revoke(identity: Identity, all: boolean) {
    await this.db.transaction(async (c) => {
      await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [identity.user_id]);
      await c.query(
        'UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND ($2 OR id=$3) AND revoked_at IS NULL',
        [identity.user_id, all, identity.session_id],
      );
      await audit(c, all ? 'session.logout_all' : 'session.logout', identity.user_id);
    });
  }
}
