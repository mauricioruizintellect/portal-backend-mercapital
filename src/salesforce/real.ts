import { Injectable } from '@nestjs/common';
import { Config } from '../config';
import {
  accountPattern,
  idPattern,
  Money,
  noPortfolio,
  PortfolioQuery,
  PortfolioSource,
  Position,
} from '../portfolio/portfolio';
import { Row, SalesforceTransport, unavailable } from './transport';

function string(row: Row, field: string): string {
  const value = row[field];
  if (typeof value !== 'string' || !value) throw unavailable();
  return value;
}
function money(row: Row, fields: { amount: string; currency: string }): Money {
  const amount = string(row, fields.amount);
  const currency = string(row, fields.currency);
  if (!/^-?\d+(?:\.\d+)?$/.test(amount) || !/^[A-Z]{3}$/.test(currency)) throw unavailable();
  return { amount, currency };
}
function instant(row: Row, field: string) {
  const value = string(row, field);
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(value) || !Number.isFinite(Date.parse(value)))
    throw unavailable();
  return new Date(value).toISOString();
}
@Injectable()
export class SalesforcePortfolio extends PortfolioSource {
  constructor(
    private readonly config: Config,
    private readonly api: SalesforceTransport,
  ) {
    super();
  }
  async read(account: string, query: PortfolioQuery) {
    if (!accountPattern.test(account) || (query.after && !idPattern.test(query.after)))
      throw unavailable();
    const { summary: s, position: p, classes } = this.config.sf!.map;
    const bearer = await this.api.authorize();
    const scoped = (f: typeof s) => f.account + " = '" + account + "'";
    const snapshot =
      'SELECT ' +
      [...new Set([s.account, s.cut, s.amount, s.currency])].join(',') +
      ' FROM ' +
      s.object +
      ' WHERE ' +
      scoped(s);
    const cuts = await this.api.query(
      bearer,
      snapshot +
        (query.beforeCut ? ' AND ' + s.cut + ' < ' + new Date(query.beforeCut).toISOString() : '') +
        ' ORDER BY ' +
        s.cut +
        ' DESC LIMIT 26',
      26,
    );
    const selected =
      query.cut || query.beforeCut
        ? await this.api.query(
            bearer,
            snapshot +
              (query.cut ? ' AND ' + s.cut + ' = ' + new Date(query.cut).toISOString() : '') +
              ' ORDER BY ' +
              s.cut +
              ' DESC LIMIT 1',
            1,
          )
        : cuts;
    for (const row of [...cuts, ...selected]) if (row[s.account] !== account) throw unavailable();
    const row = selected[0];
    if (!row) throw noPortfolio();
    const cut = instant(row, s.cut);
    if (query.cut && cut !== new Date(query.cut).toISOString()) throw unavailable();
    const fields = [
      ...new Set(['Id', p.account, p.cut, p.name, p.instrument, p.category, p.amount, p.currency]),
    ];
    const positions = await this.api.query(
      bearer,
      'SELECT ' +
        fields.join(',') +
        ' FROM ' +
        p.object +
        ' WHERE ' +
        scoped(p) +
        ' AND ' +
        p.cut +
        ' = ' +
        cut +
        (query.after ? " AND Id > '" + query.after + "'" : '') +
        ' ORDER BY Id LIMIT ' +
        (query.limit + 1),
      query.limit + 1,
    );
    const page: Position[] = positions.slice(0, query.limit).map((record) => {
      const id = string(record, 'Id');
      const category = classes.get(string(record, p.category));
      if (
        !idPattern.test(id) ||
        record[p.account] !== account ||
        instant(record, p.cut) !== cut ||
        !category
      )
        throw unavailable();
      return {
        id,
        category,
        name: string(record, p.name),
        instrument: string(record, p.instrument),
        value: money(record, p),
      };
    });
    const availableCuts = cuts.slice(0, 25).map((r) => instant(r, s.cut));
    return {
      cut,
      availableCuts,
      nextBeforeCut: cuts.length > 25 ? availableCuts.at(-1)! : null,
      total: money(row, s),
      positions: page,
      nextAfter: positions.length > query.limit ? page.at(-1)!.id : null,
    };
  }
}
