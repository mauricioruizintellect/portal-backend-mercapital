import { Matches } from 'class-validator';
import { NotFoundException } from '@nestjs/common';

export const accountPattern = /^[A-Za-z0-9_-]{1,80}$/;
export const idPattern = /^[A-Za-z0-9]{15}(?:[A-Za-z0-9]{3})?$/;
// Salesforce no envía moneda. El propietario del dato confirmó que todo el portafolio es USD.
export const portfolioCurrency = 'USD';

export class AccountParams {
  @Matches(accountPattern) accountId!: string;
}
export interface Money {
  amount: string;
  currency: string;
}
export interface Segment {
  label: string;
  amount: Money;
}
export interface PortfolioSummary {
  accountId: string;
  cutDate: string;
  capitalInvested: Money;
  availableLiquidity: Money;
  totalAmount: Money;
  // Puntos porcentuales: "6.80" es 6,80 %. Null cuando Salesforce no lo calcula.
  weightedYieldPercent: string | null;
  byType: Segment[];
  byTerm: Segment[];
  byIssuer: Segment[];
  bySector: Segment[];
}
export interface FixedIncomeInvestment {
  issuer: string | null;
  purchaseDate: string | null;
  maturityDate: string | null;
  type: string | null;
  yieldPercent: string | null;
  nominalValue: Money | null;
  // Solo https. Salesforce entrega la URL del emisor sin validar.
  memoUrl: string | null;
}
export interface FixedIncomeDetail {
  accountId: string;
  cutDate: string;
  investments: FixedIncomeInvestment[];
  totalNominalValue: Money;
  weightedYieldPercent: string | null;
}
export interface EquityIssuer {
  issuer: string | null;
  memoUrl: string | null;
  maxMarketPrice: Money | null;
  totalEffectiveValue: Money | null;
  totalQuantity: string | null;
}
export interface EquityInvestment {
  issuer: string | null;
  purchaseDate: string | null;
  type: string | null;
  purchasePrice: Money | null;
  marketPrice: Money | null;
  quantity: string | null;
  effectiveValue: Money | null;
  memoUrl: string | null;
}
export interface EquityDetail {
  accountId: string;
  cutDate: string;
  summary: { byIssuer: EquityIssuer[]; totalEffectiveValue: Money };
  detail: { investments: EquityInvestment[]; totalEffectiveValue: Money };
}
export interface LiquidityMovement {
  date: string | null;
  description: string | null;
  previousBalance: Money | null;
  debit: Money | null;
  credit: Money | null;
  availableLiquidity: Money;
}
export interface LiquidityDetail {
  accountId: string;
  cutDate: string;
  movements: LiquidityMovement[];
  totalDebit: Money;
  totalCredit: Money;
  totalAvailableLiquidity: Money;
}
export interface MaturityPayment {
  issuer: string | null;
  paymentDate: string;
  capital: Money;
  interest: Money;
}
export interface MaturityMonth {
  year: number;
  month: number;
  capital: Money;
  interest: Money;
}
export interface MaturitiesDetail {
  accountId: string;
  cutDate: string;
  monthlySummary: MaturityMonth[];
  currentAndPrevious: MaturityPayment[];
  totalCapitalCurrentAndPrevious: Money;
  totalInterestCurrentAndPrevious: Money;
  nextMonth: MaturityPayment[];
  totalCapitalNextMonth: Money;
  totalInterestNextMonth: Money;
}
export abstract class PortfolioSource {
  abstract maturities(account: string): Promise<MaturitiesDetail>;
  abstract liquidity(account: string): Promise<LiquidityDetail>;
  abstract summary(account: string): Promise<PortfolioSummary>;
  abstract equity(account: string): Promise<EquityDetail>;
  abstract fixedIncome(account: string): Promise<FixedIncomeDetail>;
}
export const noPortfolio = () => new NotFoundException('PORTFOLIO_NO_DATA');
