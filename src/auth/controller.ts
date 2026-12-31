import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Config } from '../config';
import { Sessions } from '../sessions/sessions';
import {
  AuthRequest,
  clear,
  deliver,
  ipOf,
  Public,
  Roles,
  refreshCredential,
  trustedOrigin,
} from '../sessions/http';
import {
  ChallengeDto,
  ChangeDto,
  EmailDto,
  LoginDto,
  RedeemDto,
  RefreshDto,
  VerifyDto,
} from './http.dto';
import { OtpLogin } from './otp';
import { Passwords } from './passwords';

@Roles('admin', 'client')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly loginFlow: OtpLogin,
    private readonly passwords: Passwords,
    private readonly sessions: Sessions,
    private readonly config: Config,
  ) {}

  @Get('me')
  me(@Req() req: AuthRequest) {
    return { userId: req.identity.user_id, email: req.identity.email, role: req.identity.role };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (dto.client === 'web') trustedOrigin(req, this.config);
    const result = await this.loginFlow.login(dto.email, dto.password, dto.client, ipOf(req));
    if (!result.authenticated) return result;
    const delivered = deliver(res, dto.client, result.tokens);
    return dto.client === 'web' ? { authenticated: true } : { authenticated: true, ...delivered };
  }
  @Public()
  @Post('otp/resend')
  @HttpCode(200)
  resend(@Body() dto: ChallengeDto, @Req() req: Request) {
    return this.loginFlow.resend(dto.challenge, ipOf(req));
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  async verify(
    @Body() dto: VerifyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { client, tokens } = await this.loginFlow.verify(
      dto.challenge,
      dto.code,
      ipOf(req),
      this.config.origins.includes(req.headers.origin ?? ''),
    );
    return deliver(res, client, tokens);
  }
  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const [raw, client] = refreshCredential(req, dto.refreshToken);
    return deliver(res, client, await this.sessions.rotate(raw, client));
  }
  @Public()
  @Post('password/recover')
  @HttpCode(202)
  async recover(@Body() dto: EmailDto, @Req() req: Request) {
    await this.passwords.recover(dto.email, ipOf(req));
    return { accepted: true };
  }

  @Public()
  @Post('password/reset')
  @HttpCode(204)
  reset(@Body() dto: RedeemDto, @Req() req: Request) {
    return this.passwords.redeem(dto.token, 'recover', dto.password, ipOf(req));
  }

  @Public()
  @Post('invitation/accept')
  @HttpCode(204)
  accept(@Body() dto: RedeemDto, @Req() req: Request) {
    return this.passwords.redeem(dto.token, 'invite', dto.password, ipOf(req));
  }

  @Post('password/change')
  @HttpCode(204)
  async change(
    @Body() dto: ChangeDto,
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.passwords.change(req.identity.user_id, dto.currentPassword, dto.password, ipOf(req));
    if (req.identity.client === 'web') clear(res);
  }
  private async revoke(req: AuthRequest, res: Response, all: boolean) {
    if (Object.keys(req.body ?? {}).length) throw new BadRequestException();
    await this.sessions.revoke(req.identity, all);
    if (req.identity.client === 'web') clear(res);
  }
  @Post('logout')
  @HttpCode(204)
  logout(@Req() req: AuthRequest, @Res({ passthrough: true }) res: Response) {
    return this.revoke(req, res, false);
  }

  @Post('logout-all')
  @HttpCode(204)
  logoutAll(@Req() req: AuthRequest, @Res({ passthrough: true }) res: Response) {
    return this.revoke(req, res, true);
  }
}
