import { mapping } from './salesforce/mapping';
import { Injectable } from '@nestjs/common';
import { isEmail } from 'class-validator';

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

@Injectable()
export class Config {
  readonly mode = choice('NODE_ENV', ['development', 'test', 'production'] as const);
  readonly production = this.mode === 'production';
  readonly database = required('DATABASE_URL');
  readonly secret = required('OTP_SECRET');
  readonly origins = required('WEB_ORIGINS')
    .split(',')
    .map((v) => origin(v.trim(), this.production));
  readonly port = Number(process.env.PORT ?? 3000);
  readonly mail = choice('MAIL_PROVIDER', ['mock', 'postmark'] as const);
  readonly salesforce = choice('SALESFORCE_PROVIDER', ['mock', 'real'] as const);
  readonly postmark =
    this.mail === 'postmark'
      ? { token: required('POSTMARK_TOKEN'), from: required('MAIL_FROM') }
      : null;
  readonly sf =
    this.salesforce === 'real'
      ? {
          origin: origin(required('SF_ORIGIN'), true),
          id: required('SF_CLIENT_ID'),
          secret: required('SF_CLIENT_SECRET'),
          version: required('SF_API_VERSION'),
          map: mapping(required('SF_MAPPING')),
        }
      : null;

  constructor() {
    const url = new URL(this.database);
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      (this.production &&
        (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.search))
    )
      throw new Error('DATABASE_URL');
    if (!/^[0-9a-f]{64}$/i.test(this.secret)) throw new Error('OTP_SECRET');
    if (!Number.isInteger(this.port) || this.port < 1 || this.port > 65535) throw new Error('PORT');
    if (this.production && (this.mail === 'mock' || this.salesforce === 'mock'))
      throw new Error('Proveedor simulado');
    if (this.postmark && !isEmail(this.postmark.from)) throw new Error('MAIL_FROM');
    if (
      this.sf &&
      (!/^v[0-9]{2,3}\.0$/.test(this.sf.version) || !this.sf.origin.endsWith('.my.salesforce.com'))
    )
      throw new Error('SF_ORIGIN / SF_API_VERSION');
  }
}
