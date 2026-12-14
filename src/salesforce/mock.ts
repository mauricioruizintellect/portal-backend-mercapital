import { Injectable } from '@nestjs/common';
import { noPortfolio, PortfolioQuery, PortfolioSource, Position } from '../portfolio/portfolio';

const cut = '2026-01-31T23:59:59.000Z';
const positions: Position[] = [
  {
    id: '000000000000001',
    instrument: 'DEMO-BONO',
    name: 'Bono de ejemplo',
    category: 'fixedIncome',
    value: { amount: '1250.00', currency: 'USD' },
  },
  {
    id: '000000000000002',
    instrument: 'DEMO-ACC',
    name: 'Acción de ejemplo',
    category: 'equity',
    value: { amount: '200.50', currency: 'USD' },
  },
  {
    id: '000000000000003',
    instrument: 'DEMO-CAJA',
    name: 'Liquidez de ejemplo',
    category: 'cash',
    value: { amount: '42.10', currency: 'USD' },
  },
];
@Injectable()
export class MockPortfolio extends PortfolioSource {
  async read(account: string, query: PortfolioQuery) {
    if (account !== 'DEMO-A' || (query.cut && new Date(query.cut).toISOString() !== cut))
      throw noPortfolio();
    const remaining = positions.filter((p) => !query.after || p.id > query.after);
    const page = remaining.slice(0, query.limit);
    return {
      cut,
      availableCuts: !query.beforeCut || Date.parse(cut) < Date.parse(query.beforeCut) ? [cut] : [],
      nextBeforeCut: null,
      total: { amount: '1492.60', currency: 'USD' },
      positions: page,
      nextAfter: remaining.length > page.length ? page.at(-1)!.id : null,
    };
  }
}
