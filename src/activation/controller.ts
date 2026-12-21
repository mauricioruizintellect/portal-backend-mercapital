import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { AuthRequest, Roles } from '../sessions/http';
import { accountIdPattern, activationIds, ActivationCatalog } from './catalog';
import { ClientInvitations } from './invitations';

class CatalogQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Matches(accountIdPattern) after?: string;
}
class Selection {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @Matches(accountIdPattern, { each: true })
  accountIds!: string[];
}
class Confirmation extends Selection {
  @Matches(/^[a-f0-9]{64}$/) fingerprint!: string;
}
class InvitationQuery {
  @IsOptional() @IsUUID() before?: string;
}
class InvitationParams {
  @IsUUID() id!: string;
}

@Roles('admin')
@Controller('admin')
export class ActivationController {
  constructor(
    private readonly catalog: ActivationCatalog,
    private readonly invitations: ClientInvitations,
  ) {}

  @Get('accounts')
  search(@Query() query: CatalogQuery) {
    return this.catalog.search(
      query.q ?? '',
      query.after ? activationIds([query.after])[0] : undefined,
    );
  }

  @Post('invitations/preview')
  @HttpCode(200)
  preview(@Body() body: Selection) {
    return this.catalog.preview(activationIds(body.accountIds));
  }

  @Post('invitations')
  @HttpCode(202)
  create(
    @Req() req: AuthRequest,
    @Body() body: Confirmation,
    @Headers('idempotency-key') key: string,
  ) {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key ?? ''))
      throw new BadRequestException();
    return this.invitations.create(
      req.identity.user_id,
      activationIds(body.accountIds),
      body.fingerprint,
      key.toLowerCase(),
    );
  }

  @Get('invitations')
  list(@Query() query: InvitationQuery) {
    return this.invitations.list(query.before);
  }

  @Post('invitations/:id/resend')
  @HttpCode(204)
  resend(@Req() req: AuthRequest, @Param() params: InvitationParams) {
    if (Object.keys(req.body ?? {}).length) throw new BadRequestException();
    return this.invitations.resend(req.identity.user_id, params.id);
  }

  @Post('invitations/:id/cancel')
  @HttpCode(204)
  cancel(@Req() req: AuthRequest, @Param() params: InvitationParams) {
    if (Object.keys(req.body ?? {}).length) throw new BadRequestException();
    return this.invitations.cancel(req.identity.user_id, params.id);
  }
}
