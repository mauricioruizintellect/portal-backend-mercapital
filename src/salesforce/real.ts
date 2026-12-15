import { Injectable } from '@nestjs/common';
import {
  idPattern,
  Money,
  PortfolioSource,
  PortfolioSummary,
  portfolioCurrency,
  Segment,
} from '../portfolio/portfolio';
import { Row, SalesforceTransport, unavailable } from './transport';

const decimal = /^-?\d+(?:\.\d+)?$/;
const summaryPath = '/mercapital/v1/portafolio/resumen';

// Salesforce responde siempre con el Id de 18 caracteres. Se calcula el sufijo de control
// (sensible a mayúsculas) para comparar con el Id de 15 que pudiera estar vinculado.
function id18(id: string): string {
  if (id.length === 18) return id;
  let suffix = '';
  for (let i = 0; i < 15; i += 5) {
    let bits = 0;
    for (let j = 0; j < 5; j++) if (/[A-Z]/.test(id.charAt(i + j))) bits |= 1 << j;
    suffix += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ012345'[bits];
  }
  return id + suffix;
}
function text(value: unknown): string {
  if (typeof value !== 'string') throw unavailable();
  return value;
}
function amount(value: unknown): string {
  const result = text(value);
  if (!decimal.test(result)) throw unavailable();
  return result;
}
function usd(value: unknown): Money {
  return { amount: amount(value), currency: portfolioCurrency };
}
function series(value: unknown): Segment[] {
  if (!Array.isArray(value)) throw unavailable();
  return value.map((item: Row) => {
    if (!item || typeof item !== 'object') throw unavailable();
    return { label: text(item.etiqueta), amount: usd(item.valor) };
  });
}
function cutDate(value: unknown): string {
  const result = text(value);
  const parsed = new Date(result + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || parsed.toISOString().slice(0, 10) !== result)
    throw unavailable();
  return result;
}

@Injectable()
export class SalesforcePortfolio extends PortfolioSource {
  constructor(private readonly api: SalesforceTransport) {
    super();
  }
  async summary(account: string): Promise<PortfolioSummary> {
    if (!idPattern.test(account)) throw unavailable();
    const bearer = await this.api.authorize();
    const body = await this.api.apexGet(bearer, summaryPath, { accountId: account });
    // Defensa contra datos cruzados: nunca devolver el resumen de otra cuenta.
    if (body.accountId !== id18(account)) throw unavailable();
    return {
      accountId: account,
      cutDate: cutDate(body.fechaCorte),
      capitalInvested: usd(body.capitalInvertido),
      availableLiquidity: usd(body.liquidezDisponible),
      totalAmount: usd(body.montoTotal),
      weightedYieldPercent:
        body.rendimientoPonderado === null ? null : amount(body.rendimientoPonderado),
      byType: series(body.porTipo),
      byTerm: series(body.porPlazo),
      byIssuer: series(body.porEmisor),
      bySector: series(body.porSector),
    };
  }
}
