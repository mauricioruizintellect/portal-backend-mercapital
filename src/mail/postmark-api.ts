import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { MailCredentials } from '../config';
import { HtmlMail, logoCid, logoFilename } from './content';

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
      if (
        typeof data.ID !== 'number' ||
        !Number.isSafeInteger(data.ID) ||
        data.ID < 1 ||
        data.TrackOpens === true
      )
        throw unavailable();
    } catch {
      throw unavailable();
    }
  }

  async send(
    settings: MailCredentials,
    to: string,
    subject: string,
    text: string,
    content?: HtmlMail,
  ) {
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
          ...(content && {
            HtmlBody: content.html,
            Attachments: [
              {
                Name: logoFilename(content.logo),
                Content: content.logo.bytes.toString('base64'),
                ContentType: content.logo.type,
                ContentID: 'cid:' + logoCid,
              },
            ],
          }),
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
