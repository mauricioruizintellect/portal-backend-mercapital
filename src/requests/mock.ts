import type { CaseSummaryLookup } from './service-requests';
import {
  NewServiceRequest,
  RequestOptions,
  RequestSource,
  typeOptions,
} from './service-requests';
export class MockRequests extends RequestSource {
  private readonly cases = new Map<
    string,
    {
      account: string;
      user: string;
      key: string;
      caseNumber: string;
      subject: string;
      status: string;
      description: string;
    }
  >();
  async create(
    account: string,
    user: string,
    key: string,
    body: NewServiceRequest,
  ): Promise<string> {
    const existing = await this.reconcile(account, user, key);
    if (existing) return existing;
    const index = this.cases.size + 1;
    const id = '500' + String(index).padStart(12, '0') + 'AAA';
    this.cases.set(id, {
      account,
      user,
      key,
      caseNumber: String(index).padStart(8, '0'),
      subject: body.requestType,
      status: 'En revisión',
      description: body.detail,
    });
    return id;
  }
  async caseSummaries(requestIds: string[]): Promise<CaseSummaryLookup> {
    return Object.fromEntries(
      requestIds.map((requestId) => {
        const record = this.cases.get(requestId);
        return [
          requestId,
          record
            ? {
                caseNumber: record.caseNumber,
                subject: record.subject,
                status: record.status,
                description: record.description,
              }
            : null,
        ];
      }),
    );
  }
  async reconcile(account: string, user: string, key: string): Promise<string | null> {
    return (
      [...this.cases.entries()].find(
        ([, r]) => r.account === account && r.user === user && r.key === key,
      )?.[0] ?? null
    );
  }
  async options(account: string): Promise<RequestOptions> {
    return {
      accountId: account,
      requestTypes: typeOptions(),
      recentInvestments:
        account === 'DEMO-A'
          ? [
              {
                orderId: 'a02000000000001AAA',
                code: 'DEMO-1',
                issuer: 'Emisor Alfa',
                securityType: 'Acción',
                amount: { amount: '100.00', currency: 'USD' },
                registeredDate: '2026-06-15',
              },
            ]
          : [],
      sourceLimitReached: false,
    };
  }
}
