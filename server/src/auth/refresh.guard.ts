import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { RefreshCookie } from './refresh-cookie.js';

const refreshTokens = new WeakMap<Request, string>();

@Injectable()
export class RefreshGuard implements CanActivate {
  constructor(private readonly cookie: RefreshCookie) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const token = this.cookie.read(request);
    if (!token) {
      throw new UnauthorizedException('Login required');
    }
    refreshTokens.set(request, token);
    return true;
  }
}

export const RefreshToken = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const token = refreshTokens.get(
      context.switchToHttp().getRequest<Request>(),
    );
    if (!token) {
      throw new Error('This route does not use RefreshGuard');
    }
    return token;
  },
);
