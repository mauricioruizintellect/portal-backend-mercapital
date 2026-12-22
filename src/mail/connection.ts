import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { isEmail } from 'class-validator';
import { Pool, PoolClient } from 'pg';
import { Config, MailCredentials, MailMode, MailProvider } from '../config';
import { audit, Database } from '../database';
import { PostmarkApi } from './postmark-api';
import { ResendApi } from './resend-api';
import { GoogleWorkspaceApi } from './google-workspace-api';
import { Limits } from '../auth/limits';
import { defaultLogo, ImageType, mailContent } from './content';
import { photoType } from '../advisors/photo';

export const mailLogoLimit = 512 * 1024;
interface StoredLogo {
  logo: Buffer | null;
  content_type: ImageType | null;
  revision: string;
}

interface StoredConnection {
  provider: MailProvider;
  sender: string;
  enabled: boolean;
  ciphertext: Buffer;
  iv: Buffer;
  auth_tag: Buffer;
  revision: string;
  verified_at: Date | null;
}
const columns = 'provider,sender,enabled,ciphertext,iv,auth_tag,revision,verified_at';
// Para Postmark se conserva exactamente el AAD anterior a la migración.
const aad = (provider: MailProvider, sender: string, enabled: boolean) =>
  Buffer.from('mercapital:' + provider + ':v1:' + JSON.stringify([sender, enabled]));
const unavailable = () => new ServiceUnavailableException('MAIL_CONFIG_UNAVAILABLE');

@Injectable()
export class MailConnection {
  constructor(
    private readonly config: Config,
    private readonly db: Database,
    private readonly postmark: PostmarkApi,
    private readonly resend: ResendApi,
    private readonly google: GoogleWorkspaceApi,
    private readonly limits: Limits,
  ) {}

  private async stored(provider: MailProvider, connection: Pool | PoolClient = this.db.pool) {
    const result = await connection.query<StoredConnection>(
      `SELECT ${columns} FROM mail_connections WHERE provider=$1`,
      [provider],
    );
    return result.rows[0] ?? null;
  }

  private async active(connection: Pool | PoolClient = this.db.pool): Promise<MailMode> {
    const result = await connection.query<{ provider: MailMode }>(
      'SELECT provider FROM mail_delivery WHERE id=1',
    );
    return result.rows[0]?.provider ?? this.config.mail;
  }

  private key() {
    if (!this.config.mailConfigKey) throw unavailable();
    return Buffer.from(this.config.mailConfigKey, 'hex');
  }

  private decrypt(row: StoredConnection): MailCredentials {
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key(), row.iv);
      decipher.setAAD(aad(row.provider, row.sender, row.enabled));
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

  private credentials(provider: MailProvider, row: StoredConnection | null) {
    return row ? this.decrypt(row) : this.config[provider];
  }

  async deliveryCredentials(): Promise<{
    provider: MailProvider;
    settings: MailCredentials;
  } | null> {
    const provider = await this.active();
    if (provider === 'mock') {
      if (this.config.production) throw unavailable();
      return null;
    }
    const settings = this.credentials(provider, await this.stored(provider));
    if (!settings) throw new ServiceUnavailableException('MAIL_NOT_CONFIGURED');
    if (
      this.config.production &&
      provider === 'resend' &&
      settings.from.toLowerCase().endsWith('@resend.dev')
    )
      throw unavailable();
    return { provider, settings };
  }

  private statusOf(provider: MailProvider, row: StoredConnection | null, active: MailMode) {
    const bootstrap = this.config[provider];
    return {
      provider: active,
      configured: Boolean(row || bootstrap),
      editable: Boolean(this.config.mailConfigKey),
      allowMock: !this.config.production,
      sender: row?.sender ?? bootstrap?.from ?? null,
      source: row ? 'database' : bootstrap ? 'environment' : 'none',
      revision: row?.revision ?? null,
      verifiedAt: row?.verified_at?.toISOString() ?? null,
    };
  }

  async status(provider: MailProvider) {
    const [row, active] = await Promise.all([this.stored(provider), this.active()]);
    return this.statusOf(provider, row, active);
  }

  async save(
    provider: MailProvider,
    adminId: string,
    input: {
      sender: string;
      serverToken?: string;
      enabled: boolean;
      revision: string | null;
    },
  ) {
    const key = this.key();
    const sender = input.sender.trim();
    if (
      !isEmail(sender) ||
      (provider === 'resend' &&
        this.config.production &&
        input.enabled &&
        sender.toLowerCase().endsWith('@resend.dev'))
    )
      throw new BadRequestException('MAIL_CONFIG_INVALID');
    const current = await this.stored(provider);
    if ((current?.revision ?? null) !== input.revision)
      throw new ConflictException('MAIL_CONFIG_CHANGED');
    const previous = this.credentials(provider, current);
    const provided =
      provider === 'google' ? input.serverToken?.replace(/\s/g, '') : input.serverToken?.trim();
    const token = provided || previous?.token;
    if (!token || /\s/.test(token) || (provider === 'google' && !/^[A-Za-z0-9]{16}$/.test(token)))
      throw new BadRequestException('MAIL_CONFIG_INVALID');
    const changed = previous?.from !== sender || previous?.token !== token;
    let verifiedAt = changed ? null : (current?.verified_at ?? null);
    if (provider === 'postmark') {
      await this.postmark.verify(token);
      verifiedAt = new Date();
    } else if (provider === 'google') {
      await this.google.verify({ from: sender, token });
      verifiedAt = new Date();
    }
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad(provider, sender, input.enabled));
    const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return this.db.transaction(async (client) => {
      await client.query(
        'INSERT INTO mail_delivery(id,provider) VALUES(1,$1) ON CONFLICT DO NOTHING',
        [this.config.mail],
      );
      const locked = await client.query<{ provider: MailMode }>(
        'SELECT provider FROM mail_delivery WHERE id=1 FOR UPDATE',
      );
      const active = locked.rows[0]!.provider;
      const next = input.enabled ? provider : active === provider ? 'mock' : active;
      if (this.config.production && next === 'mock')
        throw new BadRequestException('MAIL_CONFIG_INVALID');

      const result = await client.query<StoredConnection>(
        `INSERT INTO mail_connections(provider,sender,enabled,ciphertext,iv,auth_tag,updated_by,verified_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT(provider) DO UPDATE SET sender=excluded.sender,enabled=excluded.enabled,
           ciphertext=excluded.ciphertext,iv=excluded.iv,auth_tag=excluded.auth_tag,
           updated_by=excluded.updated_by,updated_at=now(),revision=gen_random_uuid(),verified_at=excluded.verified_at
         WHERE mail_connections.revision=$9 RETURNING ${columns}`,
        [provider, sender, input.enabled, ciphertext, iv, tag, adminId, verifiedAt, input.revision],
      );
      const saved = result.rows[0];
      if (!saved) throw new ConflictException('MAIL_CONFIG_CHANGED');
      await client.query('UPDATE mail_delivery SET provider=$1 WHERE id=1', [next]);
      await audit(client, 'mail.configuration_updated', adminId);
      return this.statusOf(provider, saved, next);
    });
  }

  async logo() {
    const result = await this.db.pool.query<StoredLogo>(
      'SELECT logo,content_type,revision FROM mail_branding WHERE id=1',
    );
    const row = result.rows[0];
    if (!row) throw unavailable();
    return {
      ...(row.logo && row.content_type ? { bytes: row.logo, type: row.content_type } : defaultLogo),
      custom: row.logo !== null,
      revision: row.revision,
    };
  }

  async logoStatus() {
    const { bytes, ...logo } = await this.logo();
    return { ...logo, base64: bytes.toString('base64') };
  }

  async saveLogo(adminId: string, base64: string | null, revision: string) {
    let bytes: Buffer | null = null;
    let type: ImageType | null = null;
    if (base64 !== null) {
      try {
        bytes = Buffer.from(base64, 'base64');
        if (bytes.length > mailLogoLimit || bytes.toString('base64') !== base64) throw Error();
        type = photoType(bytes);
      } catch {
        throw new BadRequestException('INVALID_MAIL_LOGO');
      }
    }
    const row = await this.db.transaction(async (client) => {
      const result = await client.query<StoredLogo>(
        `UPDATE mail_branding SET logo=$1,content_type=$2,updated_by=$3,
         revision=gen_random_uuid(),updated_at=now() WHERE id=1 AND revision=$4
         RETURNING logo,content_type,revision`,
        [bytes, type, adminId, revision],
      );
      const saved = result.rows[0];
      if (!saved) throw new ConflictException('MAIL_LOGO_CHANGED');
      await audit(client, 'mail.logo_updated', adminId);
      return saved;
    });
    return {
      base64: (row.logo ?? defaultLogo.bytes).toString('base64'),
      type: row.content_type ?? defaultLogo.type,
      custom: row.logo !== null,
      revision: row.revision,
    };
  }

  async test(provider: MailProvider, adminId: string, recipient: string) {
    await this.limits.check(provider + '-test', 'account', adminId);
    const row = await this.stored(provider);
    const settings = this.credentials(provider, row);
    if (!settings) throw new ServiceUnavailableException('MAIL_NOT_CONFIGURED');
    const content = mailContent('test', '', this.config.origins[0]!, await this.logo());
    await this[provider].send(settings, recipient.trim(), content.subject, content.text, content);
    if (row)
      await this.db.pool.query(
        'UPDATE mail_connections SET verified_at=now() WHERE provider=$1 AND revision=$2',
        [provider, row.revision],
      );
    await audit(this.db.pool, 'mail.test_sent', adminId);
    return { accepted: true, checkedAt: new Date().toISOString() };
  }
}
