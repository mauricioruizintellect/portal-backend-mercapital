import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { MailCredentials } from '../config';

@Injectable()
export class ResendApi {
  async send(settings: MailCredentials, to: string, subject: string, text: string) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: 'Bearer ' + settings.token,
        },
        body: JSON.stringify({ from: settings.from, to: [to], subject, text }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error();
      }
      const result = await response.json();
      if (typeof result.id !== 'string' || !result.id) throw new Error();
    } catch {
      throw new ServiceUnavailableException('MAIL_UNAVAILABLE');
    }
  }
}
