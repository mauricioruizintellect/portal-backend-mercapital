import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Config, PostmarkCredentials } from '../config';
import { PostmarkConnection } from './connection';
import { PostmarkApi } from './postmark-api';

export type MailKind = 'invite' | 'recover' | 'otp';
export abstract class Mail {
  abstract send(to: string, kind: MailKind, value: string): Promise<void>;
}
@Injectable()
export class MockMail extends Mail {
  // El buzón privado de desarrollo permite probar desde otro proceso sin volcar secretos al log.
  async send(to: string, kind: MailKind, value: string) {
    await mkdir('.dev-mail', { recursive: true, mode: 0o700 });
    await writeFile(
      join('.dev-mail', randomUUID() + '.json'),
      JSON.stringify({ to, kind, value }),
      { mode: 0o600, flag: 'wx' },
    );
  }
}
@Injectable()
export class PostmarkMail extends Mail {
  constructor(
    private readonly config: Config,
    private readonly api = new PostmarkApi(),
  ) {
    super();
  }
  async send(to: string, kind: MailKind, value: string) {
    if (!this.config.postmark) throw new ServiceUnavailableException('MAIL_NOT_CONFIGURED');
    await this.sendConfigured(this.config.postmark, to, kind, value);
  }
  async sendConfigured(settings: PostmarkCredentials, to: string, kind: MailKind, value: string) {
    const subject = {
      invite: 'Activa tu acceso a MERCAPITAL',
      recover: 'Recupera tu acceso a MERCAPITAL',
      otp: 'Verifica tu acceso a MERCAPITAL',
    }[kind];
    const body =
      kind === 'otp'
        ? 'Tu código de verificación es ' + value + '. Vence en 5 minutos.'
        : 'Establece tu contraseña desde este enlace de un solo uso (30 minutos):\n' +
          this.config.origins[0] +
          '/auth/' +
          kind +
          '#token=' +
          value;
    await this.api.send(settings, to, subject, body);
  }
}

export class ConfiguredMail extends Mail {
  private readonly mock = new MockMail();
  private readonly postmark: PostmarkMail;
  constructor(
    config: Config,
    private readonly connection: PostmarkConnection,
    api: PostmarkApi,
  ) {
    super();
    this.postmark = new PostmarkMail(config, api);
  }
  async send(to: string, kind: MailKind, value: string) {
    const settings = await this.connection.deliveryCredentials();
    if (settings) await this.postmark.sendConfigured(settings, to, kind, value);
    else await this.mock.send(to, kind, value);
  }
}
