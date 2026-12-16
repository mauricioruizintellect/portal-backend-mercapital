import { IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { Money, idPattern } from '../portfolio/portfolio';
import { NotFoundException } from '@nestjs/common';

export class TransactionParams {
  @Matches(/^[A-Za-z0-9_-]{1,80}$/) accountId!: string;
  @Matches(idPattern) orderId!: string;
}
export class TransactionsQuery {
  @IsOptional() @IsIn(['Compra', 'Venta']) type?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(500) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(50) pageSize = 25;
}
export interface OrderRow {
  orderId: string;
  code: string | null;
  orderDate: string | null;
  type: string | null;
  securityType: string | null;
  issuer: string | null;
  nominalValue: Money | null;
}
export interface Orders {
  accountId: string;
  orders: OrderRow[];
  sourceTotalNominalValue: Money;
  sourceLimitReached: boolean;
  totalFilteredOrders: number;
  page: number;
  pageSize: number;
}
export interface OrderDetail {
  accountId: string;
  orderId: string;
  code: string | null;
  date: string | null;
  type: string | null;
  market: string | null;
  issuer: string | null;
  quantity: string | null;
  price: string | null;
  yieldPercent: string | null;
  ratePercent: string | null;
  maturityDate: string | null;
  effectiveValue: Money | null;
  totalAmount: Money | null;
  invoiceNumber: string | null;
  exchangeCommissionPercent: string | null;
  exchangeCommission: Money | null;
  brokerCommissionPercent: string | null;
  brokerCommission: Money | null;
}
export abstract class TransactionSource {
  abstract list(account: string, query: TransactionsQuery): Promise<Orders>;
  abstract detail(account: string, order: string): Promise<OrderDetail>;
}
export const missingOrder = () => new NotFoundException('ORDER_NOT_FOUND');
