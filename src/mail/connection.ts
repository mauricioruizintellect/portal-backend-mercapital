import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { isEmail } from 'class-validator';
import { Pool, PoolClient } from 'pg';
import { Config, PostmarkCredentials } from '../config';
import { audit, Database } from '../database';
import { PostmarkApi } from './postmark-api';

interface StoredPostmark {
  sender: string;
  enabled: boolean;
  ciphertext: Buffer;
  iv: Buffer;
  auth_tag: Buffer;
  revision: string;
  updated_at: Date;
}
const columns = 'sender,enabled,ciphertext,iv,auth_tag,revision,updated_at';
const aad = (sender: string, enabled: boolean) =>
  Buffer.from('mercapital:postmark:v1:' + JSON.stringify([sender, enabled]));
const unavailable = () => new ServiceUnavailableException('MAIL_CONFIG_UNAVAILABLE');

@Injectable()
export class PostmarkConnection {
  constructor(
    private readonly config: Config,
    private readonly db: Database,
    private readonly api: PostmarkApi,
  ) {}

  private async stored(connection: Pool | PoolClient = this.db.pool) {
    const result = await connection.query<StoredPostmark>(
      `SELECT ${columns} FROM postmark_connection WHERE id=1`,
    );
    return result.rows[0] ?? null;
  }

  private key() {
    if (!this.config.mailConfigKey) throw unavailable();
    return Buffer.from(this.config.mailConfigKey, 'hex');
  }

  private decrypt(row: StoredPostmark): PostmarkCredentials {
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key(), row.iv);
      decipher.setAAD(aad(row.sender, row.enabled));
      decipher.setAuthTag(row.auth_tag);
      const token = Buffer.concat([decipher.update(row.ciphertext), decipher.final()]).toString(
        'utf8',
      );
      if (!token || /\s/.test(token) || !isEmail(row.sender)) throw unavailable();
      return { from: row.sender, token };
    } catch {
      throw unavailable();
    }
  }

  private credentials(row: StoredPostmark | null) {
    return row ? this.decrypt(row) : this.config.postmark;
  }

  async savedCredentials(): Promise<PostmarkCredentials> {
    const settings = this.credentials(await this.stored());
    if (!settings) throw new ServiceUnavailableException('MAIL_NOT_CONFIGURED');
    return settings;
  }

  // Solo en desarrollo se permite conservar explícitamente el buzón simulado.
  async deliveryCredentials(): Promise<PostmarkCredentials | null> {
    const row = await this.stored();
    const enabled = row?.enabled ?? this.config.mail === 'postmark';
    if (!enabled) {
      if (this.config.production) throw unavailable();
      return null;
    }
    const settings = this.credentials(row);
    if (!settings) throw new ServiceUnavailableException('MAIL_NOT_CONFIGURED');
    return settings;
  }

  private statusOf(row: StoredPostmark | null) {
    return {
      provider: (row?.enabled ?? this.config.mail === 'postmark') ? 'postmark' : 'mock',
      configured: Boolean(row || this.config.postmark),
      editable: Boolean(this.config.mailConfigKey),
      allowMock: !this.config.production,
      sender: row?.sender ?? this.config.postmark?.from ?? null,
      source: row ? 'database' : this.config.postmark ? 'environment' : 'none',
      revision: row?.revision ?? null,
      verifiedAt: row?.updated_at.toISOString() ?? null,
    };
  }

  async status() {
    return this.statusOf(await this.stored());
  }

  async save(
    adminId: string,
    input: { sender: string; serverToken?: string; enabled: boolean; revision: string | null },
  ) {
    const key = this.key();
    const sender = input.sender.trim();
    if (!isEmail(sender) || (this.config.production && !input.enabled))
      throw new BadRequestException('MAIL_CONFIG_INVALID');
    const current = await this.stored();
    if ((current?.revision ?? null) !== input.revision)
      throw new ConflictException('MAIL_CONFIG_CHANGED');
    const previous = this.credentials(current);
    const token = input.serverToken?.trim() || previous?.token;
    if (!token || /\s/.test(token)) throw new BadRequestException('MAIL_CONFIG_INVALID');
    await this.api.verify(token);

    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad(sender, input.enabled));
    const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return this.db.transaction(async (client) => {
      const result = await client.query<StoredPostmark>(
        `INSERT INTO postmark_connection(id,sender,enabled,ciphertext,iv,auth_tag,updated_by)
         VALUES(1,$1,$2,$3,$4,$5,$6)
         ON CONFLICT(id) DO UPDATE SET sender=excluded.sender,enabled=excluded.enabled,
           ciphertext=excluded.ciphertext,iv=excluded.iv,auth_tag=excluded.auth_tag,
           updated_by=excluded.updated_by,updated_at=now(),revision=gen_random_uuid()
         WHERE postmark_connection.revision=$7 RETURNING ${columns}`,
        [sender, input.enabled, ciphertext, iv, tag, adminId, input.revision],
      );
      const saved = result.rows[0];
      if (!saved) throw new ConflictException('MAIL_CONFIG_CHANGED');
      await audit(client, 'mail.configuration_updated', adminId);
      return this.statusOf(saved);
    });
  }
}
