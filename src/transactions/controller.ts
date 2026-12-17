import { BadRequestException, Controller, Get, Param, Query, Req } from '@nestjs/common';
import { Accounts } from '../authorization/accounts';
import { AccountParams } from '../portfolio/portfolio';
import { cutDate } from '../salesforce/real';
import { AuthRequest, Roles } from '../sessions/http';
import { TransactionParams, TransactionsQuery, TransactionSource } from './transactions';

@Roles('client')
@Controller('accounts/:accountId/transactions')
export class TransactionsController {
  constructor(
    private readonly accounts: Accounts,
    private readonly source: TransactionSource,
  ) {}
  @Get()
  async list(
    @Req() req: AuthRequest,
    @Param() params: AccountParams,
    @Query() query: TransactionsQuery,
  ) {
    try {
      if (query.from) cutDate(query.from);
      if (query.to) cutDate(query.to);
    } catch {
      throw new BadRequestException();
    }
    if (query.from && query.to && query.from > query.to) throw new BadRequestException();
    const account = await this.accounts.require(req.identity, params.accountId);
    return this.source.list(account, query);
  }
  @Get(':orderId')
  async detail(@Req() req: AuthRequest, @Param() params: TransactionParams) {
    const account = await this.accounts.require(req.identity, params.accountId);
    return this.source.detail(account, params.orderId);
  }
}
