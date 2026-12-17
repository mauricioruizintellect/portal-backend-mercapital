import { Controller, Get, Param, Req, Res, StreamableFile } from '@nestjs/common';
import { Response } from 'express';
import { Accounts } from '../authorization/accounts';
import { AccountParams } from '../portfolio/portfolio';
import { AuthRequest, Roles } from '../sessions/http';
import { StatementParams, StatementSource } from './statements';

@Roles('client')
@Controller('accounts/:accountId/statements')
export class StatementsController {
  constructor(
    private readonly accounts: Accounts,
    private readonly source: StatementSource,
  ) {}
  @Get(':documentId/pdf')
  async download(
    @Req() req: AuthRequest,
    @Param() params: StatementParams,
    @Res({ passthrough: true }) res: Response,
  ) {
    const account = await this.accounts.require(req.identity, params.accountId);
    const stream = await this.source.download(account, params.documentId);
    const stop = () => stream.destroy();
    res.once('close', stop);
    stream.once('close', () => res.off('close', stop));
    return new StreamableFile(stream, {
      type: 'application/pdf',
      disposition: 'attachment; filename="estado-de-cuenta-' + params.documentId + '.pdf"',
    });
  }
  @Get()
  async list(@Req() req: AuthRequest, @Param() params: AccountParams) {
    const account = await this.accounts.require(req.identity, params.accountId);
    return this.source.list(account);
  }
}
