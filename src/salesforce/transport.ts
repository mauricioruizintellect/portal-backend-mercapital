import { HttpException, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { Config, SalesforceCredentials, salesforceOrigin } from '../config';
import { SalesforceConnection } from './connection';
import { missingOrder } from '../transactions/transactions';
import { missingStatement } from '../documents/statements';
import { noPortfolio } from '../portfolio/portfolio';

export const unavailable = () => new ServiceUnavailableException('SALESFORCE_UNAVAILABLE');
export type Row = Record<string, unknown>;
export interface SalesforceAuthorization {
  origin: string;
  accessToken: string;
}

async function json(response: Response): Promise<Record<string, unknown>> {
  if (!response.body) throw unavailable();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 512 * 1024) {
      await reader.cancel();
      throw unavailable();
    }
    chunks.push(value);
  }
  // El lexema numérico original evita pérdida de precisión al leer importes Salesforce.
  const data = JSON.parse(
    Buffer.concat(chunks).toString('utf8'),
    (_key, value, context?: { source: string }) =>
      typeof value === 'number' ? context!.source : value,
  );
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw unavailable();
  return data;
}

@Injectable()
export class SalesforceTransport {
  constructor(
    private readonly config: Config,
    @Optional() private readonly connection?: SalesforceConnection,
  ) {}

  async authorize(): Promise<SalesforceAuthorization> {
    const settings = this.connection ? await this.connection.credentials() : this.config.sf;
    if (!settings) throw unavailable();
    return this.authorizeCredentials(settings);
  }

  // La autorización conserva su dominio para que una rotación concurrente no redirija un token a otro host.
  async authorizeCredentials(s: SalesforceCredentials): Promise<SalesforceAuthorization> {
    try {
      const origin = salesforceOrigin(s.origin);
      const response = await fetch(origin + '/services/oauth2/token', {
        method: 'POST',
        redirect: 'error',
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: s.id,
          client_secret: s.secret,
        }),
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw unavailable();
      }
      const data = await json(response);
      if (typeof data.access_token !== 'string' || !data.access_token) throw unavailable();
      return { origin, accessToken: data.access_token };
    } catch {
      throw unavailable();
    }
  }

  async query(authorization: SalesforceAuthorization, soql: string): Promise<Row[]> {
    try {
      const url = new URL('/services/data/v66.0/query', authorization.origin);
      url.searchParams.set('q', soql);
      const response = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: 'Bearer ' + authorization.accessToken,
          Accept: 'application/json',
        },
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw unavailable();
      }
      const body = await json(response);
      if (
        body.done !== true ||
        !Array.isArray(body.records) ||
        body.records.length > 51 ||
        body.records.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
      ) {
        throw unavailable();
      }
      return body.records;
    } catch {
      throw unavailable();
    }
  }

  async apexPost(bearer: SalesforceAuthorization, path: string, body: unknown): Promise<Row> {
    try {
      const response = await fetch(new URL('/services/apexrest' + path, bearer.origin), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: 'Bearer ' + bearer.accessToken,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw unavailable();
      }
      return await json(response);
    } catch {
      throw unavailable();
    }
  }

  async pdf(bearer: SalesforceAuthorization, version: string): Promise<Response> {
    if (!/^068[A-Za-z0-9]{15}$/.test(version)) throw unavailable();
    try {
      const response = await fetch(
        new URL(
          '/services/data/v66.0/sobjects/ContentVersion/' + version + '/VersionData',
          bearer.origin,
        ),
        {
          redirect: 'error',
          headers: { Authorization: 'Bearer ' + bearer.accessToken },
          signal: AbortSignal.timeout(15000),
        },
      );
      if (response.status !== 200) {
        await response.body?.cancel();
        throw unavailable();
      }
      // El tipo PDF se verificó en los metadatos autorizados. Salesforce puede servir el Blob como octet-stream.
      const headers = new Headers(response.headers);
      const type = headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      if (
        type !== 'application/pdf' &&
        type !== 'application/octet-stream' &&
        type !== 'application/octetstream'
      ) {
        await response.body?.cancel();
        throw unavailable();
      }
      headers.set('content-type', 'application/pdf');
      return new Response(response.body, { status: 200, headers });
    } catch {
      throw unavailable();
    }
  }

  // Un único 404 de la clase REST es dato de negocio; el resto de fallos no se expone al cliente.
  async apexGet(
    bearer: SalesforceAuthorization,
    path: string,
    params: Record<string, string>,
  ): Promise<Row> {
    const url = new URL('/services/apexrest' + path, bearer.origin);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(url, {
          redirect: 'error',
          headers: {
            Authorization: 'Bearer ' + bearer.accessToken,
            Accept: 'application/json',
          },
          // Apex calcula el resumen y consulta liquidez: necesita más margen que el token.
          signal: AbortSignal.timeout(8000),
        });
        if (response.ok) return await json(response);
        if (response.status === 404) {
          const data = await json(response).catch(() => null);
          if (data?.code === 'ORDER_NOT_FOUND') throw missingOrder();
          if (data?.code === 'STATEMENT_NOT_FOUND') throw missingStatement();
          throw data?.code === 'PORTFOLIO_NO_DATA' ? noPortfolio() : unavailable();
        }
        await response.body?.cancel();
        const retryable = [429, 502, 503, 504].includes(response.status);
        const header = response.headers.get('retry-after');
        const wait =
          header === null
            ? 150
            : /^\d+$/.test(header)
              ? Number(header) * 1000
              : Math.max(0, Date.parse(header) - Date.now());
        if (retryable && attempt === 0 && wait <= 1000) {
          await delay(wait);
          continue;
        }
        throw unavailable();
      } catch (error) {
        if (error instanceof HttpException) throw error;
        if (error instanceof TypeError && attempt === 0) {
          await delay(150);
          continue;
        }
        throw unavailable();
      }
    }
    throw unavailable();
  }
}
