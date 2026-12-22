import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { Limits } from '../auth/limits';
import { audit, Database } from '../database';
import { AuthRequest, Roles } from '../sessions/http';
import { PostmarkConnection } from './connection';
import { PostmarkApi } from './postmark-api';

class ConfigurationInput {
  @IsEmail() @MaxLength(254) sender!: string;
  @IsOptional() @IsString() @Length(1, 512) serverToken?: string;
  @IsBoolean() enabled!: boolean;
  @ValidateIf((_object, value) => value !== null) @IsUUID() revision!: string | null;
}
class TestInput {
  @IsEmail() @MaxLength(254) recipient!: string;
}

@Roles('admin')
@Controller('admin/postmark')
export class PostmarkConfigurationController {
  constructor(
    private readonly connection: PostmarkConnection,
    private readonly api: PostmarkApi,
    private readonly limits: Limits,
    private readonly db: Database,
  ) {}

  @Get()
  status() {
    return this.connection.status();
  }

  @Post()
  @HttpCode(200)
  save(@Req() req: AuthRequest, @Body() input: ConfigurationInput) {
    return this.connection.save(req.identity.user_id, input);
  }

  @Post('test')
  @HttpCode(200)
  async test(@Req() req: AuthRequest, @Body() input: TestInput) {
    await this.limits.check('postmark-test', 'account', req.identity.user_id);
    const settings = await this.connection.savedCredentials();
    await this.api.send(
      settings,
      input.recipient.trim(),
      'MERCAPITAL | Prueba de correo',
      'Este mensaje comprueba la configuración del correo del portal MERCAPITAL.',
    );
    await audit(this.db.pool, 'mail.test_sent', req.identity.user_id);
    return { accepted: true, checkedAt: new Date().toISOString() };
  }
}
