import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CookieOptions, Request, Response } from 'express';
import { Config } from '../config';
import { Client, Identity, Role, Sessions, Tokens } from './sessions';
import { tokenPattern } from '../auth/http.dto';

export const Public = () => SetMetadata('publicRoute', true);
export const Roles = (...roles: Role[]) => SetMetadata('allowedRoles', roles);
export type AuthRequest = Request & { identity: Identity };
export const ipOf = (req: Request) => req.ip ?? req.socket.remoteAddress ?? 'unknown';
export const accessCookie = '__Host-mc_access';
export const refreshCookie = '__Host-mc_refresh';
const options: CookieOptions = { secure: true, httpOnly: true, sameSite: 'strict', path: '/' };

function cookie(req: Request, name: string) {
  const item = req.headers.cookie
    ?.split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(name + '='));
  if (!item) return undefined;
  const value = item.slice(name.length + 1);
  if (!tokenPattern.test(value)) throw new UnauthorizedException();
  return value;
}
export function trustedOrigin(req: Request, config: Config) {
  if (!req.headers.origin || !config.origins.includes(req.headers.origin))
    throw new ForbiddenException('ORIGIN_DENIED');
}
export function refreshCredential(req: Request, raw?: string): [string, Client] {
  const web = cookie(req, refreshCookie);
  if (web && raw) throw new BadRequestException();
  if (web) return [web, 'web'];
  if (!raw) throw new UnauthorizedException();
  return [raw, 'android'];
}
export function deliver(res: Response, client: Client, tokens: Tokens) {
  if (client === 'android') return tokens;
  res.cookie(accessCookie, tokens.accessToken, { ...options, maxAge: 600000 });
  res.cookie(refreshCookie, tokens.refreshToken, { ...options, maxAge: 30 * 86400000 });
  return { expiresIn: tokens.expiresIn };
}
export function clear(res: Response) {
  res.clearCookie(accessCookie, options);
  res.clearCookie(refreshCookie, options);
}
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: Sessions,
    private readonly config: Config,
  ) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    if (req.method === 'POST') {
      if (!req.is('application/json')) throw new BadRequestException('JSON_REQUIRED');
      if (req.headers.origin || req.headers.cookie) trustedOrigin(req, this.config);
    }
    if (this.reflector.get('publicRoute', context.getHandler())) return true;
    const web = cookie(req, accessCookie);
    const auth = req.headers.authorization;
    if (web && auth) throw new BadRequestException();
    const raw = web ?? auth?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
    if (!raw) throw new UnauthorizedException();
    req.identity = await this.sessions.authenticate(raw, web ? 'web' : 'android');
    const roles = this.reflector.getAllAndOverride<Role[]>('allowedRoles', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.includes(req.identity.role)) throw new ForbiddenException('ROLE_FORBIDDEN');
    return true;
  }
}
