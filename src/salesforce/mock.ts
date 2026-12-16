import { Injectable } from '@nestjs/common';
import {
  EquityDetail,
  LiquidityDetail,
  MaturitiesDetail,
  FixedIncomeDetail,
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
  async maturities(account: string): Promise<MaturitiesDetail> {
    if (account !== 'DEMO-A') throw noPortfolio();
    return {
      accountId: account,
      cutDate: '2026-06-15',
      monthlySummary: [
        { year: 2026, month: 5, capital: usd('100.00'), interest: usd('5.00') },
        { year: 2026, month: 6, capital: usd('0.00'), interest: usd('2.00') },
        { year: 2026, month: 7, capital: usd('50.00'), interest: usd('3.00') },
      ],
      currentAndPrevious: [
        {
          issuer: 'Emisor Alfa',
          paymentDate: '2026-05-01',
          capital: usd('100.00'),
          interest: usd('5.00'),
        },
        {
          issuer: 'Emisor Alfa',
          paymentDate: '2026-06-30',
          capital: usd('0.00'),
          interest: usd('2.00'),
        },
      ],
      totalCapitalCurrentAndPrevious: usd('100.00'),
      totalInterestCurrentAndPrevious: usd('7.00'),
      nextMonth: [
        {
          issuer: 'Emisor Delta',
          paymentDate: '2026-07-31',
          capital: usd('50.00'),
          interest: usd('3.00'),
        },
      ],
      totalCapitalNextMonth: usd('50.00'),
      totalInterestNextMonth: usd('3.00'),
    };
  }
  async liquidity(account: string): Promise<LiquidityDetail> {
    if (account !== 'DEMO-A') throw noPortfolio();
    return {
      accountId: account,
      cutDate: '2026-06-15',
      movements: [
        {
          date: '2026-06-15',
          description: 'Movimiento sintético',
          previousBalance: usd('10.00'),
          debit: usd('2.00'),
          credit: usd('5.00'),
          availableLiquidity: usd('13.00'),
        },
      ],
      totalDebit: usd('2.00'),
      totalCredit: usd('5.00'),
      totalAvailableLiquidity: usd('13.00'),
    };
  }
  async equity(account: string): Promise<EquityDetail> {
    if (account !== 'DEMO-A') throw noPortfolio();
    return {
      accountId: account,
      cutDate: '2026-06-15',
      summary: {
        byIssuer: [
          {
            issuer: 'Emisor Delta',
            memoUrl: null,
            maxMarketPrice: usd('20.00'),
            totalEffectiveValue: usd('200.00'),
            totalQuantity: '10.00',
          },
        ],
        totalEffectiveValue: usd('200.00'),
      },
      detail: {
        investments: [
          {
            issuer: 'Emisor Delta',
            purchaseDate: '2026-04-10',
            type: 'ACC',
            purchasePrice: usd('18.00'),
            marketPrice: usd('20.00'),
            quantity: '10.00',
            effectiveValue: usd('200.00'),
            memoUrl: null,
          },
        ],
        totalEffectiveValue: usd('200.00'),
      },
    };
  }
  // Tres bonos sintéticos, uno vencido: el detalle de renta fija sí lo cuenta.
  async fixedIncome(account: string): Promise<FixedIncomeDetail> {
    if (account !== 'DEMO-A') throw noPortfolio();
    const bond = (purchaseDate: string, yieldPercent: string, nominal: string) => ({
      issuer: 'Emisor Alfa (EA)',
      purchaseDate,
      maturityDate: '2027-06-10',
      type: 'BON',
      yieldPercent,
      nominalValue: usd(nominal),
      memoUrl: null,
    });
    return {
      accountId: account,
      cutDate: '2026-06-15',
      investments: [
        bond('2026-03-10', '8.00', '60.00'),
        bond('2026-02-10', '14.00', '50.00'),
        bond('2026-01-10', '4.00', '40.00'),
      ],
      totalNominalValue: usd('150.00'),
      weightedYieldPercent: '9.0344827586206896551724137931034',
    };
  }
}
