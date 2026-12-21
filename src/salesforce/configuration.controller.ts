import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { IsString, IsUUID, Length, ValidateIf } from 'class-validator';
import { AuthRequest, Roles } from '../sessions/http';
import { SalesforceConnection } from './connection';
import { SalesforceTransport } from './transport';

class ConnectionInput {
  @IsString() @Length(1, 512) origin!: string;
  @IsString() @Length(1, 512) consumerKey!: string;
  @IsString() @Length(1, 1024) consumerSecret!: string;
  @ValidateIf((_object, value) => value !== null) @IsUUID() revision!: string | null;
}

@Roles('admin')
@Controller('admin/salesforce')
export class SalesforceConfigurationController {
  constructor(
    private readonly connection: SalesforceConnection,
    private readonly transport: SalesforceTransport,
  ) {}

  @Get()
  status() {
    return this.connection.status();
  }

  @Post()
  @HttpCode(200)
  save(@Req() req: AuthRequest, @Body() input: ConnectionInput) {
    return this.connection.save(req.identity.user_id, input, (settings) =>
      this.transport.authorizeCredentials(settings),
    );
  }

  @Post('test')
  @HttpCode(200)
  async test(@Req() req: AuthRequest) {
    if (Object.keys(req.body ?? {}).length) throw new BadRequestException();
    await this.transport.authorizeCredentials(await this.connection.credentials());
    return { connected: true, checkedAt: new Date().toISOString() };
  }
}
