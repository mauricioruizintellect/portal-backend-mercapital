import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { MailCredentials } from '../config';
import { HtmlMail, logoCid, logoFilename } from './content';

const unavailable = () => new ServiceUnavailableException('MAIL_UNAVAILABLE');

@Injectable()
export class GoogleWorkspaceApi {
  private transport(settings: MailCredentials) {
    // El remitente es la cuenta autenticada. El backend solo se conecta al SMTP de Google.
    return nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 587,
      secure: false,
      requireTLS: true,
      tls: { minVersion: 'TLSv1.2', servername: 'smtp.gmail.com' },
      auth: { user: settings.from, pass: settings.token },
      connectionTimeout: 3000,
      greetingTimeout: 3000,
      socketTimeout: 4000,
    });
  }

  async verify(settings: MailCredentials): Promise<void> {
    const transport = this.transport(settings);
    try {
      if (!(await transport.verify())) throw unavailable();
    } catch {
      throw unavailable();
    } finally {
      transport.close();
    }
  }

  async send(
    settings: MailCredentials,
    to: string,
    subject: string,
    text: string,
    content?: HtmlMail,
  ) {
    const transport = this.transport(settings);
    try {
      const result = await transport.sendMail({
        from: settings.from,
        to,
        subject,
        text,
        ...(content && {
          html: content.html,
          attachments: [
            {
              filename: logoFilename(content.logo),
              content: content.logo.bytes,
              contentType: content.logo.type,
              cid: logoCid,
            },
          ],
        }),
      });
      if (
        !result.accepted.some((address) => String(address).toLowerCase() === to.toLowerCase()) ||
        result.rejected.length !== 0
      )
        throw unavailable();
    } catch {
      throw unavailable();
    } finally {
      transport.close();
    }
  }
}
