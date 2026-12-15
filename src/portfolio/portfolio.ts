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
export abstract class PortfolioSource {
  abstract summary(account: string): Promise<PortfolioSummary>;
}
export const noPortfolio = () => new NotFoundException('PORTFOLIO_NO_DATA');
