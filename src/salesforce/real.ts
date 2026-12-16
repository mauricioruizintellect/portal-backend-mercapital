import { Injectable } from '@nestjs/common';
import {
  EquityDetail,
  LiquidityDetail,
  MaturitiesDetail,
  MaturityPayment,
  FixedIncomeDetail,
  FixedIncomeInvestment,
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
export function id18(id: string): string {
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
function optionalText(value: unknown): string | null {
  return value === null ? null : text(value);
}
function optionalAmount(value: unknown): string | null {
  return value === null ? null : amount(value);
}
function optionalDate(value: unknown): string | null {
  return value === null ? null : cutDate(value);
}
// El enlace lo escribe un humano en Salesforce: solo se publica si es https.
function memoLink(value: unknown): string | null {
  if (value === null || value === '') return null;
  try {
    const url = new URL(text(value));
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}
function investment(item: Row): FixedIncomeInvestment {
  if (!item || typeof item !== 'object') throw unavailable();
  return {
    issuer: optionalText(item.emisor),
    purchaseDate: optionalDate(item.fechaCompra),
    maturityDate: optionalDate(item.fechaVencimiento),
    type: optionalText(item.tipo),
    yieldPercent: optionalAmount(item.rendimiento),
    nominalValue: item.valorNominal === null ? null : usd(item.valorNominal),
    memoUrl: memoLink(item.memoUrl),
  };
}
function series(value: unknown): Segment[] {
  if (!Array.isArray(value)) throw unavailable();
  return value.map((item: Row) => {
    if (!item || typeof item !== 'object') throw unavailable();
    return { label: text(item.etiqueta), amount: usd(item.valor) };
  });
}
function payments(value: unknown): MaturityPayment[] {
  if (!Array.isArray(value)) throw unavailable();
  return value.map((row: Row) => {
    if (!row || typeof row !== 'object') throw unavailable();
    return {
      issuer: optionalText(row.emisor),
      paymentDate: cutDate(row.fechaPago),
      capital: usd(row.capital),
      interest: usd(row.interes),
    };
  });
}
function calendarInteger(value: unknown, min: number, max: number): number {
  // El transporte conserva todos los números JSON como lexemas decimales.
  const raw = text(value);
  if (!/^\d+$/.test(raw)) throw unavailable();
  const number = Number(raw);
  if (!Number.isInteger(number) || number < min || number > max) throw unavailable();
  return number;
}
export function cutDate(value: unknown): string {
  const result = text(value);
  const parsed = new Date(result + 'T00:00:00Z');
  // toISOString lanza RangeError con meses o días imposibles: se comprueba antes.
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(result) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== result
  )
    throw unavailable();
  return result;
}

@Injectable()
export class SalesforcePortfolio extends PortfolioSource {
  constructor(private readonly api: SalesforceTransport) {
    super();
  }
  // Un token y una lectura por consulta. Valida que Salesforce respondió por la cuenta pedida.
  private async read(account: string, path: string): Promise<Row> {
    if (!idPattern.test(account)) throw unavailable();
    const bearer = await this.api.authorize();
    const body = await this.api.apexGet(bearer, path, { accountId: account });
    // Defensa contra datos cruzados: nunca devolver datos de otra cuenta.
    if (body.accountId !== id18(account)) throw unavailable();
    return body;
  }

  async summary(account: string): Promise<PortfolioSummary> {
    const body = await this.read(account, '/mercapital/v1/portafolio/resumen');
    return {
      accountId: account,
      cutDate: cutDate(body.fechaCorte),
      capitalInvested: usd(body.capitalInvertido),
      availableLiquidity: usd(body.liquidezDisponible),
      totalAmount: usd(body.montoTotal),
      weightedYieldPercent: optionalAmount(body.rendimientoPonderado),
      byType: series(body.porTipo),
      byTerm: series(body.porPlazo),
      byIssuer: series(body.porEmisor),
      bySector: series(body.porSector),
    };
  }

  async maturities(account: string): Promise<MaturitiesDetail> {
    const body = await this.read(account, '/mercapital/v1/portafolio/vencimientos');
    const date = cutDate(body.fechaCorte);
    if (!Array.isArray(body.resumenMensual) || body.resumenMensual.length !== 3)
      throw unavailable();
    const monthlySummary = body.resumenMensual.map((row: Row, index: number) => {
      if (!row || typeof row !== 'object') throw unavailable();
      const year = calendarInteger(row.anio, 1, 9999);
      const month = calendarInteger(row.mes, 1, 12);
      const expected = new Date(date + 'T00:00:00Z');
      expected.setUTCDate(1);
      expected.setUTCMonth(expected.getUTCMonth() + index - 1);
      if (expected.getUTCFullYear() !== year || expected.getUTCMonth() + 1 !== month)
        throw unavailable();
      return { year, month, capital: usd(row.capital), interest: usd(row.interes) };
    });
    return {
      accountId: account,
      cutDate: date,
      monthlySummary,
      currentAndPrevious: payments(body.corteYAnterior),
      totalCapitalCurrentAndPrevious: usd(body.totalCapitalCorteYAnterior),
      totalInterestCurrentAndPrevious: usd(body.totalInteresCorteYAnterior),
      nextMonth: payments(body.proximoMes),
      totalCapitalNextMonth: usd(body.totalCapitalProximoMes),
      totalInterestNextMonth: usd(body.totalInteresProximoMes),
    };
  }

  async liquidity(account: string): Promise<LiquidityDetail> {
    const body = await this.read(account, '/mercapital/v1/portafolio/liquidez');
    if (!Array.isArray(body.movimientos)) throw unavailable();
    return {
      accountId: account,
      cutDate: cutDate(body.fechaCorte),
      movements: body.movimientos.map((row: Row) => {
        if (!row || typeof row !== 'object') throw unavailable();
        return {
          date: optionalDate(row.fecha),
          description: optionalText(row.descripcion),
          previousBalance: row.saldoAnterior === null ? null : usd(row.saldoAnterior),
          debit: row.debito === null ? null : usd(row.debito),
          credit: row.credito === null ? null : usd(row.credito),
          availableLiquidity: usd(row.liquidezDisponible),
        };
      }),
      totalDebit: usd(body.totalDebito),
      totalCredit: usd(body.totalCredito),
      totalAvailableLiquidity: usd(body.totalLiquidezDisponible),
    };
  }

  async equity(account: string): Promise<EquityDetail> {
    const body = await this.read(account, '/mercapital/v1/portafolio/renta-variable');
    const summary = body.resumen as Row;
    const detail = body.detalle as Row;
    if (
      !summary ||
      !detail ||
      !Array.isArray(summary.porEmisor) ||
      !Array.isArray(detail.inversiones)
    )
      throw unavailable();
    const date = cutDate(summary.fechaCorte);
    if (cutDate(detail.fechaCorte) !== date) throw unavailable();
    return {
      accountId: account,
      cutDate: date,
      summary: {
        byIssuer: summary.porEmisor.map((row: Row) => {
          if (!row || typeof row !== 'object') throw unavailable();
          return {
            issuer: optionalText(row.emisor),
            memoUrl: memoLink(row.memoUrl),
            maxMarketPrice: row.precioMercadoMax === null ? null : usd(row.precioMercadoMax),
            totalEffectiveValue:
              row.valorEfectivoTotal === null ? null : usd(row.valorEfectivoTotal),
            totalQuantity: optionalAmount(row.cantidadTotal),
          };
        }),
        totalEffectiveValue: usd(summary.totalValorEfectivo),
      },
      detail: {
        investments: detail.inversiones.map((row: Row) => {
          if (!row || typeof row !== 'object') throw unavailable();
          return {
            issuer: optionalText(row.emisor),
            purchaseDate: optionalDate(row.fechaCompra),
            type: optionalText(row.tipo),
            purchasePrice: row.precioCompra === null ? null : usd(row.precioCompra),
            marketPrice: row.precioMercado === null ? null : usd(row.precioMercado),
            quantity: optionalAmount(row.cantidad),
            effectiveValue: row.valorEfectivo === null ? null : usd(row.valorEfectivo),
            memoUrl: memoLink(row.memoUrl),
          };
        }),
        totalEffectiveValue: usd(detail.totalValorEfectivo),
      },
    };
  }

  async fixedIncome(account: string): Promise<FixedIncomeDetail> {
    const body = await this.read(account, '/mercapital/v1/portafolio/renta-fija');
    if (!Array.isArray(body.inversiones)) throw unavailable();
    return {
      accountId: account,
      cutDate: cutDate(body.fechaCorte),
      investments: body.inversiones.map(investment),
      totalNominalValue: usd(body.totalValorNominal),
      weightedYieldPercent: optionalAmount(body.rendimientoPonderado),
    };
  }
}
