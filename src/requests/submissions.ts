import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Database } from '../database';
import { digest } from '../auth/credentials';
import { Accounts } from '../authorization/accounts';
import { Identity } from '../sessions/sessions';

export interface ServiceRequest {
  subject: string;
  message: string;
}
// Contrato interno para la futura escritura en Salesforce. Una respuesta ambigua requiere conciliación.
@Injectable()
export class Submissions {
  constructor(
    private readonly db: Database,
    private readonly accounts: Accounts,
  ) {}
  async create(
    identity: Identity,
    account: string,
    key: string,
    body: ServiceRequest,
    submit: (account: string, user: string, key: string, body: ServiceRequest) => Promise<string>,
  ) {
    const authorized = await this.accounts.require(identity, account);
    const scope = [identity.user_id, authorized, key];
    const hash = digest(JSON.stringify([body.subject, body.message]));
    const inserted = await this.db.pool.query(
      `INSERT INTO request_submissions(user_id,account_id,key,payload_hash)
      VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [...scope, hash],
    );
    if (!inserted.rowCount) {
      const result = await this.db.pool.query(
        `SELECT payload_hash,external_id FROM request_submissions
        WHERE user_id=$1 AND account_id=$2 AND key=$3`,
        scope,
      );
      const existing = result.rows[0];
      if (!existing.payload_hash.equals(hash)) throw new ConflictException('IDEMPOTENCY_CONFLICT');
      if (!existing.external_id) throw new ConflictException('SUBMISSION_PENDING');
      return String(existing.external_id);
    }
    try {
      const id = await submit(authorized, identity.user_id, key, body);
      if (!id) throw new Error();
      await this.db.pool.query(
        'UPDATE request_submissions SET external_id=$4 WHERE user_id=$1 AND account_id=$2 AND key=$3',
        [...scope, id],
      );
      return id;
    } catch {
      throw new ServiceUnavailableException('SUBMISSION_UNCONFIRMED');
    }
  }
}
