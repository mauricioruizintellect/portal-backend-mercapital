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
import { AuthRequest, Roles } from '../sessions/http';
import { MailConnection } from './connection';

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
  constructor(private readonly connection: MailConnection) {}
  @Get()
  status() {
    return this.connection.status('postmark');
  }
  @Post()
  @HttpCode(200)
  save(@Req() req: AuthRequest, @Body() input: ConfigurationInput) {
    return this.connection.save('postmark', req.identity.user_id, input);
  }
  @Post('test')
  @HttpCode(200)
  async test(@Req() req: AuthRequest, @Body() input: TestInput) {
    return this.connection.test('postmark', req.identity.user_id, input.recipient);
  }
}

@Roles('admin')
@Controller('admin/resend')
export class ResendConfigurationController {
  constructor(private readonly connection: MailConnection) {}
  @Get()
  status() {
    return this.connection.status('resend');
  }
  @Post()
  @HttpCode(200)
  save(@Req() req: AuthRequest, @Body() input: ConfigurationInput) {
    return this.connection.save('resend', req.identity.user_id, input);
  }
  @Post('test')
  @HttpCode(200)
  async test(@Req() req: AuthRequest, @Body() input: TestInput) {
    return this.connection.test('resend', req.identity.user_id, input.recipient);
  }
}

@Roles('admin')
@Controller('admin/google')
export class GoogleWorkspaceConfigurationController {
  constructor(private readonly connection: MailConnection) {}
  @Get()
  status() {
    return this.connection.status('google');
  }
  @Post()
  @HttpCode(200)
  save(@Req() req: AuthRequest, @Body() input: ConfigurationInput) {
    return this.connection.save('google', req.identity.user_id, input);
  }
  @Post('test')
  @HttpCode(200)
  async test(@Req() req: AuthRequest, @Body() input: TestInput) {
    return this.connection.test('google', req.identity.user_id, input.recipient);
  }
}
