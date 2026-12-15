import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Config } from '../config';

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
  constructor(private readonly config: Config) {
    super();
  }
  async send(to: string, kind: MailKind, value: string) {
    const settings = this.config.postmark!;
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
    try {
      const response = await fetch('https://api.postmarkapp.com/email', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(3500),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Postmark-Server-Token': settings.token,
        },
        body: JSON.stringify({
          From: settings.from,
          To: to,
          Subject: subject,
          TextBody: body,
          TrackOpens: false,
          TrackLinks: 'None',
          MessageStream: 'outbound',
        }),
      });
      if (!response.ok || (await response.json()).ErrorCode !== 0) throw new Error();
    } catch {
      throw new ServiceUnavailableException('MAIL_UNAVAILABLE');
    }
  }
}
