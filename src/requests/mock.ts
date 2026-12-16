import { NewServiceRequest, RequestOptions, RequestSource, typeOptions } from './service-requests';
export class MockRequests extends RequestSource {
  private readonly cases = new Map<string, { account: string; user: string; key: string }>();
  async create(
    account: string,
    user: string,
    key: string,
    body: NewServiceRequest,
  ): Promise<string> {
    const existing = await this.reconcile(account, user, key);
    if (existing) return existing;
    const id = '500' + String(this.cases.size + 1).padStart(12, '0') + 'AAA';
    this.cases.set(id, {
      account,
      user,
      key,
    });
    return id;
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
