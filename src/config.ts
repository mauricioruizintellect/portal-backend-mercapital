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
    if (this.production && (this.mail === 'mock' || this.salesforce === 'mock'))
      throw new Error('Proveedor simulado');
    if (this.postmark && !isEmail(this.postmark.from)) throw new Error('MAIL_FROM');
    if (this.sf && !this.sf.origin.endsWith('.my.salesforce.com')) throw new Error('SF_ORIGIN');
  }
}
