import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AccessTokens, type Login } from './access-tokens.js';
import { Public } from './public.js';

const logins = new WeakMap<Request, Login>();

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly accessTokens: AccessTokens,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride(Public, targets)) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    const [, token] =
      /^Bearer ([\w.-]+)$/i.exec(request.headers.authorization ?? '') ?? [];
    const login = token && (await this.accessTokens.verify(token));
    if (!login) {
      throw new UnauthorizedException('Login required');
    }
    logins.set(request, login);
    return true;
  }
}

export const CurrentLogin = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Login => {
    const login = logins.get(context.switchToHttp().getRequest<Request>());
    if (!login) {
      throw new Error('This route does not require a login');
    }
    return login;
  },
);
