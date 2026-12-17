import { Controller, Get, Param, Req } from '@nestjs/common';
import { Accounts } from '../authorization/accounts';
import { AuthRequest, Roles } from '../sessions/http';
import { AccountParams, PortfolioSource } from './portfolio';

@Roles('client')
@Controller('accounts/:accountId/portfolio')
export class PortfolioController {
  constructor(
    private readonly accounts: Accounts,
    private readonly source: PortfolioSource,
  ) {}
  @Get('summary')
  async summary(@Req() req: AuthRequest, @Param() params: AccountParams) {
    // La autorización por cuenta vive aquí: la identidad técnica de Salesforce puede leer todas.
    const authorized = await this.accounts.require(req.identity, params.accountId);
    return this.source.summary(authorized);
  }
  @Get('maturities')
  async maturities(@Req() req: AuthRequest, @Param() params: AccountParams) {
    const authorized = await this.accounts.require(req.identity, params.accountId);
    return this.source.maturities(authorized);
  }
  @Get('liquidity')
  async liquidity(@Req() req: AuthRequest, @Param() params: AccountParams) {
    const authorized = await this.accounts.require(req.identity, params.accountId);
    return this.source.liquidity(authorized);
  }
  @Get('equity')
  async equity(@Req() req: AuthRequest, @Param() params: AccountParams) {
    const authorized = await this.accounts.require(req.identity, params.accountId);
    return this.source.equity(authorized);
  }
  @Get('fixed-income')
  async fixedIncome(@Req() req: AuthRequest, @Param() params: AccountParams) {
    const authorized = await this.accounts.require(req.identity, params.accountId);
    return this.source.fixedIncome(authorized);
  }
}
