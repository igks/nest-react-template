import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AccessTokens } from './access-tokens.js';
import { isPublic } from './public.js';
import { allowsTemporaryPassword } from './temporary-password.js';

const userIds = new WeakMap<Request, number>();

@Injectable()
export class LoginGuard implements CanActivate {
  constructor(
    private readonly accessTokens: AccessTokens,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (isPublic(this.reflector, targets)) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    const [, token] =
      /^Bearer ([\w.-]+)$/i.exec(request.headers.authorization ?? '') ?? [];
    const login = await this.accessTokens.verify(token ?? '');
    if (!login) {
      throw new UnauthorizedException('Login required');
    }
    if (
      login.mustChangePassword &&
      !allowsTemporaryPassword(this.reflector, targets)
    ) {
      throw new ForbiddenException('Change your password first');
    }
    userIds.set(request, login.userId);
    return true;
  }
}

export const CurrentUserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): number =>
    userIdOf(context.switchToHttp().getRequest<Request>()),
);

export function userIdOf(request: Request): number {
  const userId = userIds.get(request);
  if (!userId) {
    throw new Error('A public route has no current user');
  }
  return userId;
}
