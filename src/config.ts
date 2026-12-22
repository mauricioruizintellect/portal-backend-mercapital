import { Injectable } from '@nestjs/common';
import { isEmail } from 'class-validator';
import { isIP } from 'node:net';

function required(key: string): string {
  const value = process.env[key];
  if (!value?.trim()) throw new Error(key);
  return value;
}

function choice<T extends string>(key: string, options: readonly T[]): T {
  const value = required(key) as T;
  if (!options.includes(value)) throw new Error(key);
  return value;
}

function origin(raw: string, production: boolean): string {
  const url = new URL(raw);
  if (
    url.origin !== raw ||
    !(
      url.protocol === 'https:' ||
      (!production && url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))
    )
  ) {
    throw new Error('Origen inválido');
  }
  return url.origin;
}

export type MailProvider = 'postmark' | 'resend' | 'google';
export type MailMode = MailProvider | 'mock';
export interface MailCredentials {
  token: string;
  from: string;
}

export interface SalesforceCredentials {
  origin: string;
  id: string;
  secret: string;
}

export function salesforceOrigin(raw: string): string {
  const url = new URL(raw.trim());
  if (
    url.protocol !== 'https:' ||
    !url.hostname.endsWith('.my.salesforce.com') ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('SF_ORIGIN');
  return url.origin;
}

@Injectable()
export class Config {
  readonly mode = choice('NODE_ENV', ['development', 'test', 'production'] as const);
  readonly production = this.mode === 'production';
  readonly deploymentTarget = process.env.DEPLOYMENT_TARGET ?? 'host';
  readonly listenHost = this.deploymentTarget === 'docker' ? '0.0.0.0' : '127.0.0.1';
  readonly trustProxy =
    this.deploymentTarget === 'docker' ? process.env.TRUSTED_PROXY_IP?.trim() || false : 'loopback';
  readonly database = required('DATABASE_URL');
  readonly secret = required('OTP_SECRET');
  readonly origins = required('WEB_ORIGINS')
    .split(',')
    .map((v) => origin(v.trim(), this.production));
  readonly port = Number(process.env.PORT ?? 3000);
  readonly mail = choice('MAIL_PROVIDER', ['mock', 'postmark', 'resend', 'google'] as const);
  readonly salesforce = choice('SALESFORCE_PROVIDER', ['mock', 'real'] as const);
  readonly salesforceAdmin = process.env.SALESFORCE_ADMIN_PROVIDER
    ? choice('SALESFORCE_ADMIN_PROVIDER', ['mock', 'real'] as const)
    : this.salesforce;
  readonly mailConfigKey = process.env.MAIL_CONFIG_ENCRYPTION_KEY?.trim() || null;
  readonly postmark: MailCredentials | null =
    (this.mail === 'postmark' &&
      (!this.mailConfigKey ||
        process.env.POSTMARK_TOKEN?.trim() ||
        process.env.MAIL_FROM?.trim())) ||
    (process.env.POSTMARK_TOKEN?.trim() && process.env.MAIL_FROM?.trim())
      ? { token: required('POSTMARK_TOKEN'), from: required('MAIL_FROM') }
      : null;
  readonly resend: MailCredentials | null =
    (this.mail === 'resend' &&
      (!this.mailConfigKey ||
        process.env.RESEND_API_KEY?.trim() ||
        process.env.RESEND_FROM?.trim())) ||
    (process.env.RESEND_API_KEY?.trim() && process.env.RESEND_FROM?.trim())
      ? { token: required('RESEND_API_KEY'), from: required('RESEND_FROM') }
      : null;
  readonly google: MailCredentials | null =
    (this.mail === 'google' &&
      (!this.mailConfigKey ||
        process.env.GOOGLE_SMTP_USER?.trim() ||
        process.env.GOOGLE_SMTP_APP_PASSWORD?.trim())) ||
    (process.env.GOOGLE_SMTP_USER?.trim() && process.env.GOOGLE_SMTP_APP_PASSWORD?.trim())
      ? {
          from: required('GOOGLE_SMTP_USER').trim(),
          token: required('GOOGLE_SMTP_APP_PASSWORD').replace(/\s/g, ''),
        }
      : null;
  readonly sfConfigKey = process.env.SF_CONFIG_ENCRYPTION_KEY?.trim() || null;
  readonly sf: SalesforceCredentials | null =
    (this.salesforce === 'real' || this.salesforceAdmin === 'real') &&
    (!this.sfConfigKey ||
      process.env.SF_ORIGIN ||
      process.env.SF_CLIENT_ID ||
      process.env.SF_CLIENT_SECRET)
      ? {
          origin: salesforceOrigin(required('SF_ORIGIN')),
          id: required('SF_CLIENT_ID'),
          secret: required('SF_CLIENT_SECRET'),
        }
      : null;

  constructor() {
    if (!['host', 'docker'].includes(this.deploymentTarget)) throw new Error('DEPLOYMENT_TARGET');
    const url = new URL(this.database);
    const databaseHosts =
      this.deploymentTarget === 'docker' ? ['database'] : ['localhost', '127.0.0.1', '[::1]'];
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      (this.production && (!databaseHosts.includes(url.hostname) || url.search || url.hash))
    )
      throw new Error('DATABASE_URL');
    // Solo la IP del Nginx frontal puede aportar cabeceras de proxy en Docker.
    if (
      this.deploymentTarget === 'docker' &&
      (this.trustProxy === false ? this.production : !isIP(this.trustProxy))
    )
      throw new Error('TRUSTED_PROXY_IP');
    if (!/^[0-9a-f]{64}$/i.test(this.secret)) throw new Error('OTP_SECRET');
    if (!Number.isInteger(this.port) || this.port < 1 || this.port > 65535) throw new Error('PORT');
    if (
      this.production &&
      (this.mail === 'mock' || this.salesforce === 'mock' || this.salesforceAdmin === 'mock')
    )
      throw new Error('Proveedor simulado');
    if (this.postmark && !isEmail(this.postmark.from)) throw new Error('MAIL_FROM');
    if (this.resend && !isEmail(this.resend.from)) throw new Error('RESEND_FROM');
    if (this.google && (!isEmail(this.google.from) || !/^[A-Za-z0-9]{16}$/.test(this.google.token)))
      throw new Error('GOOGLE_SMTP_CONFIG');
    if (
      this.mailConfigKey &&
      (!/^[0-9a-f]{64}$/i.test(this.mailConfigKey) ||
        [this.secret, this.sfConfigKey].some(
          (key) => key?.toLowerCase() === this.mailConfigKey?.toLowerCase(),
        ))
    )
      throw new Error('MAIL_CONFIG_ENCRYPTION_KEY');
    if (this.sfConfigKey && !/^[0-9a-f]{64}$/i.test(this.sfConfigKey))
      throw new Error('SF_CONFIG_ENCRYPTION_KEY');
    if (this.sfConfigKey && this.sfConfigKey.toLowerCase() === this.secret.toLowerCase())
      throw new Error('SF_CONFIG_ENCRYPTION_KEY');
  }
}
