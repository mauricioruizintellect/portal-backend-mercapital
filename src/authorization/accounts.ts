import { ForbiddenException, Injectable } from '@nestjs/common';
import { Database } from '../database';
import { Identity } from '../sessions/sessions';

@Injectable()
export class Accounts {
  constructor(private readonly db: Database) {}
  async require(identity: Identity, account: string) {
    const result = await this.db.pool.query(
      `SELECT l.account_id FROM account_links l
      JOIN users u ON l.user_id=u.id JOIN sessions s ON s.user_id=u.id
      WHERE u.active AND u.role='client' AND l.active AND l.user_id=$1 AND l.account_id=$2 AND s.id=$3
      AND s.revoked_at IS NULL AND least(s.access_until,s.expires_at)>now()`,
      [identity.user_id, account, identity.session_id],
    );
    if (!result.rowCount) throw new ForbiddenException('ACCOUNT_FORBIDDEN');
    return String(result.rows[0].account_id);
  }
}
