import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AccessTokens } from './access-tokens.js';
import { isPublic } from './public.js';

const userIds = new WeakMap<Request, number>();

@Injectable()
export class LoginGuard implements CanActivate {
  constructor(
    private readonly accessTokens: AccessTokens,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (isPublic(this.reflector, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    const [, token] =
      /^Bearer ([\w.-]+)$/i.exec(request.headers.authorization ?? '') ?? [];
    const userId = token && (await this.accessTokens.verify(token));
    if (!userId) {
      throw new UnauthorizedException('Login required');
    }
    userIds.set(request, userId);
    return true;
  }
}

export const CurrentUserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): number => {
    const userId = userIds.get(context.switchToHttp().getRequest<Request>());
    if (!userId) {
      throw new Error('A public route has no current user');
    }
    return userId;
  },
);
