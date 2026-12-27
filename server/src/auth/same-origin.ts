import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import { AppConfig } from '../config/app-config.js';

@Injectable()
export class SameOriginGuard implements CanActivate {
  constructor(private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const { headers } = context.switchToHttp().getRequest<Request>();
    if (headers.origin !== this.config.appOrigin || headers['x-csrf'] !== '1') {
      throw new ForbiddenException('Request from another site');
    }
    return true;
  }
}

export const SameOrigin = () =>
  applyDecorators(
    UseGuards(SameOriginGuard),
    ApiHeader({
      name: 'X-CSRF',
      required: true,
      schema: { type: 'string', enum: ['1'] },
    }),
  );
