import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Config, MailCredentials } from '../config';
import { MailConnection } from './connection';
import { PostmarkApi } from './postmark-api';
import { ResendApi } from './resend-api';
import { GoogleWorkspaceApi } from './google-workspace-api';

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
  async sendConfigured(settings: MailCredentials, to: string, kind: MailKind, value: string) {
    const { subject, body } = mailContent(this.config, kind, value);
    await this.api.send(settings, to, subject, body);
  }
}

function mailContent(config: Config, kind: MailKind, value: string) {
  const subject = {
    invite: 'Activa tu acceso a MERCAPITAL',
    recover: 'Recupera tu acceso a MERCAPITAL',
    otp: 'Verifica tu acceso a MERCAPITAL',
  }[kind];
  const body =
    kind === 'otp'
      ? 'Tu código de verificación es ' + value + '. Vence en 5 minutos.'
      : 'Establece tu contraseña desde este enlace de un solo uso (30 minutos):\n' +
        config.origins[0] +
        '/auth/' +
        kind +
        '#token=' +
        value;
  return { subject, body };
}

export class ConfiguredMail extends Mail {
  private readonly mock = new MockMail();
  constructor(
    private readonly config: Config,
    private readonly connection: MailConnection,
    private readonly postmark: PostmarkApi,
    private readonly resend: ResendApi,
    private readonly google: GoogleWorkspaceApi,
  ) {
    super();
  }
  async send(to: string, kind: MailKind, value: string) {
    const delivery = await this.connection.deliveryCredentials();
    if (!delivery) return this.mock.send(to, kind, value);
    const { subject, body } = mailContent(this.config, kind, value);
    await this[delivery.provider].send(delivery.settings, to, subject, body);
  }
}
