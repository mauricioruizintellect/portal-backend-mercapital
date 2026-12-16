import { SalesforceTransport, Row, unavailable } from '../salesforce/transport';
import { cutDate, id18 } from '../salesforce/real';
import { idPattern, Money } from '../portfolio/portfolio';
import { OrderDetail, Orders, TransactionSource, TransactionsQuery } from './transactions';

function optionalText(v: unknown): string | null {
  if (v === null) return null;
  if (typeof v !== 'string') throw unavailable();
  return v;
}
function decimal(v: unknown): string {
  if (typeof v !== 'string' || !/^-?\d+(?:\.\d+)?$/.test(v)) throw unavailable();
  return v;
}
function optionalDecimal(v: unknown): string | null {
  return v === null ? null : decimal(v);
}
function money(v: unknown): Money {
  return { amount: decimal(v), currency: 'USD' };
}
function optionalMoney(v: unknown): Money | null {
  return v === null ? null : money(v);
}
function optionalDate(v: unknown): string | null {
  return v === null ? null : cutDate(v);
}
function instant(v: unknown): string | null {
  if (v === null) return null;
  if (
    typeof v !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.test(v) ||
    !Number.isFinite(Date.parse(v))
  )
    throw unavailable();
  cutDate(v.slice(0, 10));
  return v;
}
export class SalesforceTransactions extends TransactionSource {
  constructor(private readonly api: SalesforceTransport) {
    super();
  }
  private async read(account: string, order?: string): Promise<Row> {
    if (!idPattern.test(account) || (order && !idPattern.test(order))) throw unavailable();
    const bearer = await this.api.authorize();
    const body = await this.api.apexGet(
      bearer,
      '/mercapital/v1/compras-ventas',
      order ? { accountId: account, orderId: order } : { accountId: account },
    );
    if (body.accountId !== id18(account) || (order && body.orderId !== id18(order)))
      throw unavailable();
    return body;
  }
  async list(account: string, query: TransactionsQuery): Promise<Orders> {
    const body = await this.read(account);
    if (!Array.isArray(body.ordenes) || body.ordenes.length > 500) throw unavailable();
    const seen = new Set<string>();
    const rows = body.ordenes.map((row: Row) => {
      if (
        !row ||
        typeof row.ordenId !== 'string' ||
        !idPattern.test(row.ordenId) ||
        seen.has(row.ordenId)
      )
        throw unavailable();
      seen.add(row.ordenId);
      return {
        orderId: row.ordenId,
        code: optionalText(row.codigo),
        orderDate: optionalDate(row.fechaOrden),
        type: optionalText(row.tipo),
        securityType: optionalText(row.tipoValor),
        issuer: optionalText(row.emisor),
        nominalValue: optionalMoney(row.valorNominal),
      };
    });
    const filtered = rows.filter(
      (r) =>
        (!query.type || r.type === query.type) &&
        (!query.from || (r.orderDate !== null && r.orderDate >= query.from)) &&
        (!query.to || (r.orderDate !== null && r.orderDate <= query.to)),
    );
    return {
      accountId: account,
      orders: filtered.slice((query.page - 1) * query.pageSize, query.page * query.pageSize),
      sourceTotalNominalValue: money(body.totalValorNominal),
      sourceLimitReached: rows.length === 500,
      totalFilteredOrders: filtered.length,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
  async detail(account: string, order: string): Promise<OrderDetail> {
    const b = await this.read(account, order);
    return {
      accountId: account,
      orderId: order,
      code: optionalText(b.codigo),
      date: instant(b.fecha),
      type: optionalText(b.tipo),
      market: optionalText(b.mercado),
      issuer: optionalText(b.emisor),
      quantity: optionalDecimal(b.cantidad),
      price: optionalDecimal(b.precio),
      yieldPercent: optionalDecimal(b.rendimiento),
      ratePercent: optionalDecimal(b.tasa),
      maturityDate: optionalDate(b.fechaVencimiento),
      effectiveValue: optionalMoney(b.valorEfectivo),
      totalAmount: optionalMoney(b.totalOperacion),
      invoiceNumber: optionalText(b.numeroFactura),
      exchangeCommissionPercent: optionalDecimal(b.porcentajeComisionBolsa),
      exchangeCommission: optionalMoney(b.comisionBolsa),
      brokerCommissionPercent: optionalDecimal(b.porcentajeComisionCasa),
      brokerCommission: optionalMoney(b.comisionCasa),
    };
  }
}
