import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Pool, PoolClient } from 'pg';
import { Config, SalesforceCredentials, salesforceOrigin } from '../config';
import { audit, Database } from '../database';

interface StoredConnection {
  origin: string;
  client_hint: string;
  ciphertext: Buffer;
  iv: Buffer;
  auth_tag: Buffer;
  revision: string;
  updated_at: Date;
}

const columns = 'origin,client_hint,ciphertext,iv,auth_tag,revision,updated_at';
const aad = (origin: string) => Buffer.from('mercapital:salesforce-connection:v1:' + origin);
const unavailable = () => new ServiceUnavailableException('SALESFORCE_CONFIG_UNAVAILABLE');
const clientHint = (id: string) => (id.length > 4 ? id.slice(-4) : '');

@Injectable()
export class SalesforceConnection {
  constructor(
    private readonly config: Config,
    private readonly db: Database,
  ) {}

  private async stored(connection: Pool | PoolClient = this.db.pool) {
    const result = await connection.query<StoredConnection>(
      `SELECT ${columns} FROM salesforce_connection WHERE id=1`,
    );
    return result.rows[0] ?? null;
  }

  private encryptionKey() {
    if (!this.config.sfConfigKey) throw unavailable();
    return Buffer.from(this.config.sfConfigKey, 'hex');
  }

  private decrypt(row: StoredConnection): SalesforceCredentials {
    try {
      const origin = salesforceOrigin(row.origin);
      const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), row.iv);
      decipher.setAAD(aad(origin));
      decipher.setAuthTag(row.auth_tag);
      const decoded: unknown = JSON.parse(
        Buffer.concat([decipher.update(row.ciphertext), decipher.final()]).toString('utf8'),
      );
      if (
        !decoded ||
        typeof decoded !== 'object' ||
        !('id' in decoded) ||
        !('secret' in decoded) ||
        typeof decoded.id !== 'string' ||
        !decoded.id ||
        typeof decoded.secret !== 'string' ||
        !decoded.secret
      )
        throw unavailable();
      return { origin, id: decoded.id, secret: decoded.secret };
    } catch {
      throw unavailable();
    }
  }

  async credentials(): Promise<SalesforceCredentials> {
    const row = await this.stored();
    if (row) return this.decrypt(row);
    if (this.config.sf) return this.config.sf;
    throw new ServiceUnavailableException('SALESFORCE_NOT_CONFIGURED');
  }

  private publicStatus(row: StoredConnection | null) {
    return {
      provider: this.config.salesforce,
      adminProvider: this.config.salesforceAdmin,
      editable: Boolean(this.config.sfConfigKey),
      configured: Boolean(row || this.config.sf),
      source: row ? 'database' : this.config.sf ? 'environment' : 'none',
      origin: row?.origin ?? this.config.sf?.origin ?? null,
      consumerKeyHint: row?.client_hint ?? (this.config.sf ? clientHint(this.config.sf.id) : null),
      revision: row?.revision ?? null,
      verifiedAt: row?.updated_at.toISOString() ?? null,
    };
  }

  async status() {
    return this.publicStatus(await this.stored());
  }

  private validateChange(row: StoredConnection | null, origin: string, revision: string | null) {
    if ((row?.revision ?? null) !== revision)
      throw new ConflictException('SALESFORCE_CONFIG_CHANGED');
    if (row) this.decrypt(row);
    // Una organización distinta podría interpretar los mismos AccountId de una copia de Salesforce.
    const currentOrigin = row?.origin ?? this.config.sf?.origin;
    if (
      (this.config.salesforce === 'real' || this.config.salesforceAdmin === 'real') &&
      currentOrigin &&
      origin !== currentOrigin
    )
      throw new ConflictException('SALESFORCE_ORIGIN_LOCKED');
  }

  async save(
    adminId: string,
    input: { origin: string; consumerKey: string; consumerSecret: string; revision: string | null },
    verify: (settings: SalesforceCredentials) => Promise<unknown>,
  ) {
    const key = this.encryptionKey();
    let origin: string;
    try {
      origin = salesforceOrigin(input.origin);
    } catch {
      throw new BadRequestException('SALESFORCE_INVALID_ORIGIN');
    }
    const settings = { origin, id: input.consumerKey.trim(), secret: input.consumerSecret.trim() };
    if (!settings.id || !settings.secret) throw new BadRequestException();
    this.validateChange(await this.stored(), origin, input.revision);
    // El token OAuth debe obtenerse correctamente antes de reemplazar las credenciales activas.
    await verify(settings);

    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad(origin));
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify({ id: settings.id, secret: settings.secret }), 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return this.db.transaction(async (client) => {
      this.validateChange(await this.stored(client), origin, input.revision);
      const saved = await client.query<StoredConnection>(
        `INSERT INTO salesforce_connection(id,origin,client_hint,ciphertext,iv,auth_tag,updated_by)
         VALUES(1,$1,$2,$3,$4,$5,$6)
         ON CONFLICT(id) DO UPDATE SET origin=excluded.origin,client_hint=excluded.client_hint,
           ciphertext=excluded.ciphertext,iv=excluded.iv,auth_tag=excluded.auth_tag,
           updated_by=excluded.updated_by,updated_at=now(),revision=gen_random_uuid()
         WHERE salesforce_connection.revision=$7 RETURNING ${columns}`,
        [origin, clientHint(settings.id), ciphertext, iv, authTag, adminId, input.revision],
      );
      const row = saved.rows[0];
      if (!row) throw new ConflictException('SALESFORCE_CONFIG_CHANGED');
      await audit(client, 'salesforce.configuration_updated', adminId);
      return this.publicStatus(row);
    });
  }
}
