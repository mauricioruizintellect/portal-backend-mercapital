import { Injectable } from '@nestjs/common';
import {
  noPortfolio,
  PortfolioSource,
  PortfolioSummary,
  portfolioCurrency,
} from '../portfolio/portfolio';

const usd = (amount: string) => ({ amount, currency: portfolioCurrency });
const segment = (label: string, amount: string) => ({ label, amount: usd(amount) });

// Caso sintético de conciliación: 300,00 de capital, 13,00 de liquidez y 6,80 % de rendimiento.
@Injectable()
export class MockPortfolio extends PortfolioSource {
  async summary(account: string): Promise<PortfolioSummary> {
    if (account !== 'DEMO-A') throw noPortfolio();
    return {
      accountId: account,
      cutDate: '2026-06-15',
      capitalInvested: usd('300.00'),
      availableLiquidity: usd('13.00'),
      totalAmount: usd('313.00'),
      weightedYieldPercent: '6.80',
      byType: [segment('Acción', '200.00'), segment('Bono', '100.00')],
      byTerm: [
        segment('Renta Variable', '200.00'),
        segment('Renta Fija Largo Plazo', '60.00'),
        segment('Renta Fija Corto Plazo', '40.00'),
      ],
      byIssuer: [segment('Emisor Delta (ED)', '200.00'), segment('Emisor Alfa (EA)', '100.00')],
      bySector: [segment('Financiero', '100.00')],
    };
  }
}
