import { TransactionSource, TransactionsQuery, missingOrder } from './transactions';
import { Money } from '../portfolio/portfolio';
const usd = (amount: string): Money => ({ amount, currency: 'USD' });
const rows = [
  {
    orderId: 'a02000000000001AAA',
    code: 'DEMO-1',
    orderDate: '2026-06-15',
    type: 'Compra',
    securityType: 'Acción',
    issuer: 'Emisor Alfa',
    nominalValue: usd('100.00'),
  },
  {
    orderId: 'a02000000000002AAA',
    code: 'DEMO-2',
    orderDate: '2026-05-10',
    type: 'Venta',
    securityType: 'Bono',
    issuer: 'Emisor Delta',
    nominalValue: usd('50.00'),
  },
];
export class MockTransactions extends TransactionSource {
  async list(account: string, q: TransactionsQuery) {
    const all = account === 'DEMO-A' ? rows : [];
    const filtered = all.filter(
      (r) =>
        (!q.type || r.type === q.type) &&
        (!q.from || r.orderDate >= q.from) &&
        (!q.to || r.orderDate <= q.to),
    );
    return {
      accountId: account,
      orders: filtered.slice((q.page - 1) * q.pageSize, q.page * q.pageSize),
      sourceTotalNominalValue: usd(all.length ? '150.00' : '0.00'),
      sourceLimitReached: false,
      totalFilteredOrders: filtered.length,
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async detail(account: string, order: string) {
    const row = rows.find((r) => r.orderId === order);
    if (account !== 'DEMO-A' || !row) throw missingOrder();
    return {
      accountId: account,
      orderId: order,
      code: row.code,
      date: row.orderDate + 'T12:00:00.000Z',
      type: row.type,
      market: 'Mercado Local',
      issuer: row.issuer,
      quantity: '10.00',
      price: '10.00',
      yieldPercent: null,
      ratePercent: null,
      maturityDate: null,
      effectiveValue: row.nominalValue,
      totalAmount: row.nominalValue,
      invoiceNumber: null,
      exchangeCommissionPercent: null,
      exchangeCommission: null,
      brokerCommissionPercent: null,
      brokerCommission: null,
    };
  }
}
