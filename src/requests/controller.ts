import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { IsOptional, Matches, validateSync } from 'class-validator';
import { Accounts } from '../authorization/accounts';
import { AccountParams, idPattern } from '../portfolio/portfolio';
import { id18 } from '../salesforce/real';
import { AuthRequest, Roles } from '../sessions/http';
import {
  NewServiceRequest,
  RequestSource,
  showInvestments,
  SubmissionKey,
} from './service-requests';
import { Submissions } from './submissions';

class RequestPage {
  @IsOptional() @Matches(idPattern) after?: string;
}

@Roles('client')
@Controller('accounts/:accountId/requests')
export class RequestsController {
  constructor(
    private readonly accounts: Accounts,
    private readonly source: RequestSource,
    private readonly submissions: Submissions,
  ) {}
  @Get()
  async list(
    @Req() req: AuthRequest,
    @Param() params: AccountParams,
    @Query() query: RequestPage,
  ) {
    const result = await this.submissions.list(req.identity, params.accountId, query.after);
    const caseSummaries = await this.source.caseSummaries(
      result.requests.map((item) => item.requestId),
    );
    return {
      ...result,
      requests: result.requests.map((item) => ({
        ...item,
        caseNumber: caseSummaries[item.requestId]?.caseNumber ?? null,
        subject: caseSummaries[item.requestId]?.subject ?? null,
        status: caseSummaries[item.requestId]?.status ?? null,
        description: caseSummaries[item.requestId]?.description ?? null,
      })),
    };
  }

  @Get('options')
  async options(@Req() req: AuthRequest, @Param() params: AccountParams) {
    const account = await this.accounts.require(req.identity, params.accountId);
    return this.source.options(account);
  }
  @Post()
  async create(
    @Req() req: AuthRequest,
    @Param() params: AccountParams,
    @Headers('idempotency-key') key: string,
    @Body() body: NewServiceRequest,
  ) {
    const checked = plainToInstance(SubmissionKey, { key });
    if (validateSync(checked).length) throw new BadRequestException('INVALID_REQUEST');
    key = key.toLowerCase();
    body.orderIds = body.orderIds.map(id18).sort();
    if (new Set(body.orderIds).size !== body.orderIds.length) throw new BadRequestException();
    if (!showInvestments(body.requestType) && body.orderIds.length) throw new BadRequestException();
    // La reserva idempotente precede a cualquier escritura. Salesforce repite la validación de pertenencia.
    const id = await this.submissions.create(
      req.identity,
      params.accountId,
      key,
      {
        subject: body.requestType,
        message: body.detail,
        orderIds: body.orderIds,
      },
      (account, user, key) => this.source.create(account, user, key, body),
      (account, user, key) => this.source.reconcile(account, user, key, body),
      async (account) => {
        if (!body.orderIds.length) return;
        const options = await this.source.options(account);
        const allowed = new Set(options.recentInvestments.map((r) => id18(r.orderId)));
        if (body.orderIds.some((id) => !allowed.has(id))) throw new BadRequestException();
      },
    );
    const summary = (await this.source.caseSummaries([id]))[id];
    return {
      requestId: id,
      caseNumber: summary?.caseNumber ?? null,
      subject: summary?.subject ?? null,
      status: summary?.status ?? null,
    };
  }
}
