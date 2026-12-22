import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PostmarkCredentials } from '../config';

const unavailable = () => new ServiceUnavailableException('MAIL_UNAVAILABLE');

@Injectable()
export class PostmarkApi {
  async verify(token: string): Promise<void> {
    try {
      const response = await fetch('https://api.postmarkapp.com/server', {
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: { Accept: 'application/json', 'X-Postmark-Server-Token': token },
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw unavailable();
      }
      const data = await response.json();
      if (typeof data.ID !== 'number' || !Number.isSafeInteger(data.ID) || data.ID < 1)
        throw unavailable();
    } catch {
      throw unavailable();
    }
  }

  async send(settings: PostmarkCredentials, to: string, subject: string, text: string) {
    try {
      const response = await fetch('https://api.postmarkapp.com/email', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Postmark-Server-Token': settings.token,
        },
        body: JSON.stringify({
          From: settings.from,
          To: to,
          Subject: subject,
          TextBody: text,
          TrackOpens: false,
          TrackLinks: 'None',
          MessageStream: 'outbound',
        }),
      });
      if (!response.ok || (await response.json()).ErrorCode !== 0) throw unavailable();
    } catch {
      throw unavailable();
    }
  }
}
