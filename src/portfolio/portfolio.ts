import { IsOptional, IsInt, Matches, Min, Max, IsISO8601 } from 'class-validator';
import { Type } from 'class-transformer';
import { NotFoundException } from '@nestjs/common';
import { Category } from '../salesforce/mapping';

export const accountPattern = /^[A-Za-z0-9_-]{1,80}$/;
export const idPattern = /^[A-Za-z0-9]{15}(?:[A-Za-z0-9]{3})?$/;
const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
export class AccountParams {
  @Matches(accountPattern) accountId!: string;
}
export class PortfolioQuery {
  @IsOptional() @IsISO8601({ strict: true }) @Matches(utc) cut?: string;
  @IsOptional() @IsISO8601({ strict: true }) @Matches(utc) beforeCut?: string;
  @IsOptional() @Matches(idPattern) after?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 25;
}
export interface Money {
  amount: string;
  currency: string;
}
export interface Position {
  id: string;
  instrument: string;
  name: string;
  category: Category;
  value: Money;
}
export interface Portfolio {
  cut: string;
  availableCuts: string[];
  nextBeforeCut: string | null;
  total: Money;
  positions: Position[];
  nextAfter: string | null;
}
export abstract class PortfolioSource {
  abstract read(account: string, query: PortfolioQuery): Promise<Portfolio>;
}
export const noPortfolio = () => new NotFoundException('PORTFOLIO_NO_DATA');
