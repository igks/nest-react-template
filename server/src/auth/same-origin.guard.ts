import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { AppConfig } from '../config/app-config.js';

const safeMethods = ['GET', 'HEAD'];

@Injectable()
export class SameOriginGuard implements CanActivate {
  constructor(private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const { method, headers } = context.switchToHttp().getRequest<Request>();
    const sameOrigin =
      headers.origin === this.config.appOrigin && headers['x-csrf'] === '1';
    if (!sameOrigin && !safeMethods.includes(method)) {
      throw new ForbiddenException('Request from another site');
    }
    return true;
  }
}
