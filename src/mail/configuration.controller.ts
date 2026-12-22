import { Body, Controller, Get, HttpCode, Post, Req, StreamableFile } from '@nestjs/common';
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
import { AuthRequest, Public, Roles } from '../sessions/http';
import { MailConnection, mailLogoLimit } from './connection';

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

class MailLogoInput {
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @MaxLength(Math.ceil(mailLogoLimit / 3) * 4)
  base64!: string | null;
  @IsUUID() revision!: string;
}

@Roles('admin')
@Controller('admin/mail/logo')
export class MailLogoController {
  constructor(private readonly connection: MailConnection) {}

  @Get()
  status() {
    return this.connection.logoStatus();
  }

  @Post()
  @HttpCode(200)
  save(@Req() req: AuthRequest, @Body() input: MailLogoInput) {
    return this.connection.saveLogo(req.identity.user_id, input.base64, input.revision);
  }
}

@Controller('branding/logo')
export class BrandingLogoController {
  constructor(private readonly connection: MailConnection) {}

  @Public()
  @Get()
  async logo() {
    const logo = await this.connection.logo();
    return new StreamableFile(logo.bytes, {
      type: logo.type,
      disposition: 'inline',
      length: logo.bytes.length,
    });
  }
}
