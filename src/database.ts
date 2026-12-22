import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import { Config } from './config';

@Injectable()
export class Database implements OnModuleDestroy, OnModuleInit {
  readonly pool: Pool;

  constructor(config: Config) {
    this.pool = new Pool({
      connectionString: config.database,
      max: 8,
      connectionTimeoutMillis: 2000,
      idleTimeoutMillis: 30000,
      statement_timeout: 5000,
      lock_timeout: 3000,
      idle_in_transaction_session_timeout: 10000,
      application_name: 'mercapital-api',
    });
    this.pool.on('error', () =>
      console.error(JSON.stringify({ event: 'database.connection_error' })),
    );
  }

  async onModuleInit() {
    await this.pool.query(
      'SELECT users.id,users.role FROM users, recovery_queue, advisors, activation_batches, client_invitations, salesforce_connection, mail_connections, mail_delivery, mail_branding LIMIT 0',
    );
  }
  async onModuleDestroy() {
    await this.pool.end();
  }

  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
export async function audit(db: PoolClient | Pool, event: string, userId: string | null = null) {
  await db.query('INSERT INTO audit_events(event,user_id) VALUES ($1,$2)', [event, userId]);
}
