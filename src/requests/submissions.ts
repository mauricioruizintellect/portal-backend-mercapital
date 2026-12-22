import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Database } from '../database';
import { digest } from '../auth/credentials';
import { Accounts } from '../authorization/accounts';
import { Identity } from '../sessions/sessions';

export interface ServiceRequest {
  subject: string;
  message: string;
  orderIds?: string[];
}
// Una respuesta ambigua requiere conciliación antes de confirmar la solicitud.
@Injectable()
export class Submissions {
  constructor(
    private readonly db: Database,
    private readonly accounts: Accounts,
  ) {}
  async list(identity: Identity, account: string, after = '') {
    const authorized = await this.accounts.require(identity, account);
    const result = await this.db.pool.query<{ external_id: string }>(
      `SELECT DISTINCT external_id FROM request_submissions
       WHERE user_id=$1 AND account_id=$2 AND external_id>$3
       ORDER BY external_id LIMIT 51`,
      [identity.user_id, authorized, after],
    );
    const requests = result.rows.slice(0, 50).map((row) => ({ requestId: row.external_id }));
    return {
      accountId: authorized,
      requests,
      nextAfter: result.rows.length > 50 ? requests.at(-1)!.requestId : null,
    };
  }

  async create(
    identity: Identity,
    account: string,
    key: string,
    body: ServiceRequest,
    submit: (account: string, user: string, key: string, body: ServiceRequest) => Promise<string>,
    reconcile?: (account: string, user: string, key: string) => Promise<string | null>,
    prepare?: (account: string) => Promise<void>,
  ) {
    const authorized = await this.accounts.require(identity, account);
    const scope = [identity.user_id, authorized, key];
    const hash = digest(
      JSON.stringify(
        body.orderIds === undefined
          ? [body.subject, body.message]
          : [body.subject, body.message, [...body.orderIds].sort()],
      ),
    );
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
      if (!existing) throw new ConflictException('SUBMISSION_PENDING');
      if (!existing.payload_hash.equals(hash)) throw new ConflictException('IDEMPOTENCY_CONFLICT');
      if (!existing.external_id) {
        const recovered = reconcile ? await reconcile(authorized, identity.user_id, key) : null;
        if (!recovered) throw new ConflictException('SUBMISSION_PENDING');
        await this.db.pool.query(
          'UPDATE request_submissions SET external_id=$4 WHERE user_id=$1 AND account_id=$2 AND key=$3 AND external_id IS NULL',
          [...scope, recovered],
        );
        return recovered;
      }
      return String(existing.external_id);
    }
    if (prepare) {
      try {
        await prepare(authorized);
      } catch (error) {
        // Todavía no se intentó escribir: es seguro liberar la reserva.
        await this.db.pool.query(
          'DELETE FROM request_submissions WHERE user_id=$1 AND account_id=$2 AND key=$3 AND external_id IS NULL',
          scope,
        );
        throw error;
      }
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
