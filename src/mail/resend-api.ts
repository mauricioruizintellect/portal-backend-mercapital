import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { MailCredentials } from '../config';
import { HtmlMail, logoCid, logoFilename } from './content';

@Injectable()
export class ResendApi {
  async send(
    settings: MailCredentials,
    to: string,
    subject: string,
    text: string,
    content?: HtmlMail,
  ) {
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
        body: JSON.stringify({
          from: settings.from,
          to: [to],
          subject,
          text,
          ...(content && {
            html: content.html,
            attachments: [
              {
                filename: logoFilename(content.logo),
                content: content.logo.bytes.toString('base64'),
                content_type: content.logo.type,
                content_id: logoCid,
              },
            ],
          }),
        }),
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
