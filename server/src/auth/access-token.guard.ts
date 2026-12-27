import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AccessTokens, type Login } from './access-tokens.js';

const logins = new WeakMap<Request, Login>();

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly accessTokens: AccessTokens) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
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
