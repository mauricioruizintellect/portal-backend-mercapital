import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { Config } from '../config';

export const unavailable = () => new ServiceUnavailableException('SALESFORCE_UNAVAILABLE');
export type Row = Record<string, unknown>;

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
  constructor(private readonly config: Config) {}
  private get settings() {
    return this.config.sf!;
  }

  async authorize(): Promise<string> {
    const s = this.settings;
    try {
      const response = await fetch(s.origin + '/services/oauth2/token', {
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
      return data.access_token;
    } catch {
      throw unavailable();
    }
  }

  private async get(url: URL, bearer: string) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(url, {
          redirect: 'error',
          headers: { Authorization: 'Bearer ' + bearer },
          signal: AbortSignal.timeout(3000),
        });
        if (response.ok) return await json(response);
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
        if (error instanceof TypeError && attempt === 0) {
          await delay(150);
          continue;
        }
        throw unavailable();
      }
    }
    throw unavailable();
  }

  async query(bearer: string, soql: string, max: number): Promise<Row[]> {
    const base = '/services/data/' + this.settings.version + '/query';
    let url = new URL(base, this.settings.origin);
    url.searchParams.set('q', soql);
    const rows: Row[] = [];
    for (let page = 0; page < 5; page++) {
      const data = await this.get(url, bearer);
      if (
        !Array.isArray(data.records) ||
        !data.records.every((r) => r && typeof r === 'object') ||
        data.records.length + rows.length > max
      )
        throw unavailable();
      rows.push(...data.records);
      if (data.done === true) return rows;
      const next = data.nextRecordsUrl;
      if (
        data.done !== false ||
        typeof next !== 'string' ||
        !next.startsWith(base + '/') ||
        !/^[a-zA-Z0-9-]+$/.test(next.slice(base.length + 1))
      )
        throw unavailable();
      url = new URL(next, this.settings.origin);
    }
    throw unavailable();
  }
}
