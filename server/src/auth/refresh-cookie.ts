import { Injectable } from '@nestjs/common';
import { parseCookie } from 'cookie';
import type { CookieOptions, Request, Response } from 'express';
import { AppConfig } from '../config/app-config.js';

@Injectable()
export class RefreshCookie {
  private readonly name: string;
  private readonly options: CookieOptions;

  constructor({ appOrigin }: AppConfig) {
    const secure = appOrigin.startsWith('https:');
    this.name = secure ? '__Secure-refresh' : 'refresh';
    this.options = {
      httpOnly: true,
      secure,
      sameSite: 'strict',
      path: '/api/auth',
    };
  }

  read(request: Request): string | undefined {
    return parseCookie(request.headers.cookie ?? '')[this.name];
  }

  set(response: Response, token: string, expires: Date): void {
    response.cookie(this.name, token, { ...this.options, expires });
  }

  clear(response: Response): void {
    response.clearCookie(this.name, this.options);
  }
}
