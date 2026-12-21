import { ConflictException, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import { audit, Database } from '../database';
import { digest, token } from '../auth/credentials';
import { Mail } from '../mail/mail';
import { ActivationCatalog, CatalogAccount } from './catalog';

interface Batch {
  id: string;
  payload_hash: Buffer;
}
interface InvitationJob {
  id: string;
  dispatch_id: string;
  user_id: string;
  account_id: string;
  account_type: string;
  email: string;
}

const publicColumns = `id,batch_id AS "batchId",account_id AS "accountId",account_name AS "accountName",
  account_type AS "accountType",email,status,created_at AS "createdAt",updated_at AS "updatedAt",
  expires_at AS "expiresAt",accepted_at AS "acceptedAt"`;

@Injectable()
export class ClientInvitations implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  constructor(
    private readonly db: Database,
    private readonly catalog: ActivationCatalog,
    private readonly mail: Mail,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      this.running ??= this.deliverNext()
        .catch(() => console.error(JSON.stringify({ event: 'activation.worker_failed' })))
        .finally(() => {
          this.running = undefined;
        });
    }, 1000).unref();
  }
  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }

  private async existing(connection: Pool | PoolClient, admin: string, key: string, hash: Buffer) {
    const result = await connection.query<Batch>(
      'SELECT id,payload_hash FROM activation_batches WHERE admin_id=$1 AND request_key=$2',
      [admin, key],
    );
    const row = result.rows[0];
    if (row && !row.payload_hash.equals(hash)) throw new ConflictException('IDEMPOTENCY_CONFLICT');
    return row?.id;
  }

  private async batch(connection: Pool | PoolClient, id: string) {
    const result = await connection.query(
      `SELECT ${publicColumns} FROM client_invitations WHERE batch_id=$1 ORDER BY account_id`,
      [id],
    );
    return { batchId: id, invitations: result.rows };
  }

  async create(admin: string, ids: string[], fingerprint: string, key: string) {
    const hash = digest(JSON.stringify([ids, fingerprint]));
    const previous = await this.existing(this.db.pool, admin, key, hash);
    if (previous) return this.batch(this.db.pool, previous);
    const resolved = await this.catalog.resolve(ids);
    const accounts = resolved.filter((row): row is CatalogAccount => row !== null);
    if (accounts.length !== ids.length || this.catalog.fingerprint(accounts) !== fingerprint)
      throw new ConflictException('ACTIVATION_PREVIEW_CHANGED');

    return this.db.transaction(async (client) => {
      const created = await client.query<{ id: string }>(
        `INSERT INTO activation_batches(admin_id,request_key,payload_hash)
         VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id`,
        [admin, key, hash],
      );
      if (!created.rowCount) {
        const id = await this.existing(client, admin, key, hash);
        if (!id) throw new ConflictException('IDEMPOTENCY_CONFLICT');
        return this.batch(client, id);
      }
      // Bloquear usuarios en orden estable impide que dos lotes reserven cuentas distintas al mismo correo.
      const emails = [...new Set(accounts.flatMap((row) => (row.email ? [row.email] : [])))].sort();
      for (const email of emails)
        await client.query('INSERT INTO users(email) VALUES($1) ON CONFLICT DO NOTHING', [email]);
      const users = await client.query<{ id: string; email: string }>(
        'SELECT id,email FROM users WHERE email=ANY($1::text[]) ORDER BY email FOR UPDATE',
        [emails],
      );
      const rows = await this.catalog.check(accounts, client, true);
      if (rows.some((row) => row.eligibility !== 'eligible'))
        throw new ConflictException('ACTIVATION_CONFLICT');
      const id = created.rows[0]!.id;
      for (const row of rows) {
        const user = users.rows.find((item) => item.email === row.email)!;
        await client.query(
          `INSERT INTO client_invitations(batch_id,user_id,account_id,account_name,account_type,email)
           VALUES($1,$2,$3,$4,$5,$6)`,
          [id, user.id, row.accountId, row.name, row.type, row.email],
        );
      }
      await audit(client, 'activation.batch_created', admin);
      return this.batch(client, id);
    });
  }

  async list(before?: string) {
    const result = await this.db.pool.query(
      `SELECT ${publicColumns} FROM client_invitations
       WHERE $1::uuid IS NULL OR (created_at,id)<(SELECT created_at,id FROM client_invitations WHERE id=$1)
       ORDER BY created_at DESC,id DESC LIMIT 51`,
      [before ?? null],
    );
    const invitations = result.rows.slice(0, 50);
    return { invitations, nextBefore: result.rows.length > 50 ? invitations.at(-1).id : null };
  }

  async resend(admin: string, id: string) {
    await this.db.transaction(async (client) => {
      const result = await client.query(
        `UPDATE client_invitations i SET status='pending',dispatch_id=NULL,token_digest=NULL,expires_at=NULL,updated_at=now()
         FROM users u WHERE i.id=$1 AND u.id=i.user_id AND u.active AND u.role='client'
         AND u.password_hash IS NULL AND i.status IN ('sent','unconfirmed','blocked')
         AND NOT EXISTS (SELECT 1 FROM account_links WHERE user_id=u.id)
         RETURNING i.id`,
        [id],
      );
      if (!result.rowCount) throw new ConflictException('INVITATION_STATE_CONFLICT');
      await audit(client, 'activation.resent', admin);
    });
  }

  async cancel(admin: string, id: string) {
    await this.db.transaction(async (client) => {
      const result = await client.query(
        `UPDATE client_invitations SET status='cancelled',token_digest=NULL,expires_at=NULL,updated_at=now()
         WHERE id=$1 AND status IN ('pending','sent','unconfirmed','blocked') RETURNING id`,
        [id],
      );
      if (!result.rowCount) throw new ConflictException('INVITATION_STATE_CONFLICT');
      await audit(client, 'activation.cancelled', admin);
    });
  }

  private async setStatus(job: InvitationJob, status: 'sent' | 'unconfirmed' | 'blocked') {
    await this.db.transaction(async (client) => {
      const result = await client.query(
        `UPDATE client_invitations SET status=$2,updated_at=now()
         WHERE id=$1 AND status='sending' AND dispatch_id=$3 RETURNING user_id`,
        [job.id, status, job.dispatch_id],
      );
      if (result.rowCount) await audit(client, 'activation.' + status, result.rows[0].user_id);
    });
  }

  async deliverNext() {
    // Nunca repetir automáticamente un envío cuyo resultado pudo perderse.
    await this.db.pool.query(
      `UPDATE client_invitations SET status='unconfirmed',updated_at=now()
       WHERE status='sending' AND updated_at < now()-interval '2 minutes'`,
    );
    const claimed = await this.db.pool.query<InvitationJob>(
      `UPDATE client_invitations SET status='sending',dispatch_id=gen_random_uuid(),updated_at=now() WHERE id=(
        SELECT id FROM client_invitations WHERE status='pending' ORDER BY created_at,id
        LIMIT 1 FOR UPDATE SKIP LOCKED
       ) RETURNING id,dispatch_id,user_id,account_id,account_type,email`,
    );
    const job = claimed.rows[0];
    if (!job) return;
    try {
      const account = (await this.catalog.resolve([job.account_id]))[0];
      if (!account || account.email !== job.email || account.type !== job.account_type) {
        await this.setStatus(job, 'blocked');
        return;
      }
    } catch {
      await this.setStatus(job, 'blocked');
      return;
    }

    const raw = token();
    const prepared = await this.db.pool.query(
      `UPDATE client_invitations i SET token_digest=$2,expires_at=now()+interval '30 minutes',updated_at=now()
       FROM users u WHERE i.id=$1 AND i.status='sending' AND i.dispatch_id=$3 AND u.id=i.user_id
         AND u.active AND u.role='client' AND u.password_hash IS NULL AND u.email=i.email
         AND NOT EXISTS(SELECT 1 FROM account_links WHERE user_id=u.id)
       RETURNING i.id`,
      [job.id, digest(raw), job.dispatch_id],
    );
    if (!prepared.rowCount) {
      await this.setStatus(job, 'blocked');
      return;
    }
    try {
      await this.mail.send(job.email, 'invite', raw);
    } catch {
      await this.setStatus(job, 'unconfirmed');
      return;
    }
    await this.setStatus(job, 'sent');
  }
}
