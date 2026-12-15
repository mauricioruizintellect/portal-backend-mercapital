import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { Accounts } from '../authorization/accounts';
import { AuthRequest } from '../sessions/http';
import { AccountParams, PortfolioQuery, PortfolioSource } from './portfolio';

@Controller('accounts/:accountId/portfolio')
export class PortfolioController {
  constructor(
    private readonly accounts: Accounts,
    private readonly source: PortfolioSource,
  ) {}
  @Get()
  async read(
    @Req() req: AuthRequest,
    @Param() params: AccountParams,
    @Query() query: PortfolioQuery,
  ) {
    const authorized = await this.accounts.require(req.identity, params.accountId);
    return this.source.read(authorized, query);
  }
}
