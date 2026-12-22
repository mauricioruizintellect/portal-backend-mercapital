import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Config, MailCredentials } from '../config';
import { MailConnection } from './connection';
import { PostmarkApi } from './postmark-api';
import { ResendApi } from './resend-api';
import { GoogleWorkspaceApi } from './google-workspace-api';

import { HtmlMail, MailKind, mailContent } from './content';
export type { MailKind } from './content';
export abstract class Mail {
  abstract send(to: string, kind: MailKind, value: string): Promise<void>;
}
@Injectable()
export class MockMail extends Mail {
  // El buzón privado de desarrollo permite probar desde otro proceso sin volcar secretos al log.
  async send(
    to: string,
    kind: MailKind,
    value: string,
    content?: HtmlMail & { subject: string; text: string },
  ) {
    await mkdir('.dev-mail', { recursive: true, mode: 0o700 });
    await writeFile(
      join('.dev-mail', randomUUID() + '.json'),
      JSON.stringify({
        to,
        kind,
        value,
        ...(content && {
          subject: content.subject,
          text: content.text,
          html: content.html,
          logo: { type: content.logo.type, base64: content.logo.bytes.toString('base64') },
        }),
      }),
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
    const content = mailContent(kind, value, this.config.origins[0]!, undefined, to);
    await this.api.send(settings, to, content.subject, content.text, content);
  }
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
    const content = mailContent(kind, value, this.config.origins[0]!, await this.connection.logo(), to);
    if (!delivery) return this.mock.send(to, kind, value, content);
    await this[delivery.provider].send(
      delivery.settings,
      to,
      content.subject,
      content.text,
      content,
    );
  }
}
