import { digest } from '../auth/credentials';
import { idPattern } from '../portfolio/portfolio';
import { cutDate, id18 } from '../salesforce/real';
import { Row, SalesforceTransport, unavailable } from '../salesforce/transport';
import type { CaseSummaryLookup } from './service-requests';
import {
  NewServiceRequest,
  RequestOptions,
  RequestSource,
  typeOptions,
} from './service-requests';

function optionalText(v: unknown): string | null {
  if (v === null) return null;
  if (typeof v !== 'string') throw unavailable();
  return v;
}
export class SalesforceRequests extends RequestSource {
  constructor(private readonly api: SalesforceTransport) {
    super();
  }
  private async read(account: string, user: string, params: Record<string, string>): Promise<Row> {
    if (!idPattern.test(account)) throw unavailable();
    const token = await this.api.authorize();
    const body = await this.api.apexGet(token, '/mercapital/v1/servicio-cliente', {
      accountId: account,
      userId: user,
      ...params,
    });
    if (body.accountId !== id18(account) || body.userId !== user) throw unavailable();
    return body;
  }
  async caseSummaries(requestIds: string[]): Promise<CaseSummaryLookup> {
    const ids = [...new Set(requestIds)];
    if (ids.some((id) => !/^500[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/.test(id)))
      throw unavailable();
    if (!ids.length) return {};
    if (ids.length > 50) throw unavailable();
    const canonicalIds = ids.map(id18);
    const allowed = new Set(canonicalIds);
    const token = await this.api.authorize();
    const rows = await this.api.query(
      token,
      `SELECT Id, CaseNumber, Subject, Status, Description FROM Case WHERE Id IN (${canonicalIds.map((id) => `'${id}'`).join(',')})`,
    );
    const result: CaseSummaryLookup = {};
    for (const row of rows) {
      if (
        typeof row.Id !== 'string' ||
        !idPattern.test(row.Id) ||
        !allowed.has(id18(row.Id)) ||
        typeof row.CaseNumber !== 'string' ||
        !row.CaseNumber.trim()
      )
        throw unavailable();
      result[id18(row.Id)] = {
        caseNumber: row.CaseNumber.trim(),
        subject: optionalText(row.Subject)?.trim() || null,
        status: optionalText(row.Status)?.trim() || null,
        description: optionalText(row.Description)?.trim() || null,
      };
    }
    return result;
  }
  async create(
    account: string,
    user: string,
    key: string,
    body: NewServiceRequest,
  ): Promise<string> {
    const token = await this.api.authorize();
    const result = await this.api.apexPost(token, '/mercapital/v1/servicio-cliente', {
      accountId: account,
      userId: user,
      key,
      payloadHash: digest(
        JSON.stringify([body.requestType, body.detail, [...body.orderIds].sort()]),
      ).toString('hex'),
      ...body,
    });
    if (
      result.accountId !== id18(account) ||
      result.userId !== user ||
      typeof result.requestId !== 'string' ||
      !/^500[A-Za-z0-9]{15}$/.test(result.requestId)
    )
      throw unavailable();
    return result.requestId;
  }
  async reconcile(
    account: string,
    user: string,
    key: string,
    body: NewServiceRequest,
  ): Promise<string | null> {
    const result = await this.read(account, user, {
      action: 'reconcile',
      key,
      payloadHash: digest(
        JSON.stringify([body.requestType, body.detail, [...body.orderIds].sort()]),
      ).toString('hex'),
    });
    if (result.requestId === null) return null;
    if (typeof result.requestId !== 'string' || !/^500[A-Za-z0-9]{15}$/.test(result.requestId))
      throw unavailable();
    return result.requestId;
  }
  async options(account: string): Promise<RequestOptions> {
    if (!idPattern.test(account)) throw unavailable();
    const token = await this.api.authorize();
    const body = await this.api.apexGet(token, '/mercapital/v1/servicio-cliente', {
      accountId: account,
    });
    if (
      body.accountId !== id18(account) ||
      !Array.isArray(body.ordenes) ||
      body.ordenes.length > 200
    )
      throw unavailable();
    const seen = new Set<string>();
    const recentInvestments = body.ordenes.map((r: Row) => {
      if (!r || typeof r.id !== 'string' || !idPattern.test(r.id) || seen.has(r.id))
        throw unavailable();
      seen.add(r.id);
      const amount = optionalText(r.monto);
      if (amount !== null && !/^-?\d+(?:\.\d+)?$/.test(amount)) throw unavailable();
      return {
        orderId: r.id,
        code: optionalText(r.codigo),
        issuer: optionalText(r.emisor),
        securityType: optionalText(r.tipoValor),
        amount: amount === null ? null : { amount, currency: 'USD' },
        registeredDate: r.fechaRegistro === null ? null : cutDate(r.fechaRegistro),
      };
    });
    return {
      accountId: account,
      requestTypes: typeOptions(),
      recentInvestments,
      sourceLimitReached: recentInvestments.length === 200,
    };
  }
}
