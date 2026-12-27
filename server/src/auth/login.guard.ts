import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AccessTokens } from './access-tokens.js';

const userIds = new WeakMap<Request, number>();

@Injectable()
export class LoginGuard implements CanActivate {
  constructor(private readonly accessTokens: AccessTokens) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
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
      throw new Error('This route does not use LoginGuard');
    }
    return userId;
  },
);
