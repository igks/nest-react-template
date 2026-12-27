import { Injectable } from '@nestjs/common';
import type { CookieOptions, Response } from 'express';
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

  set(response: Response, token: string, expires: Date): void {
    response.cookie(this.name, token, { ...this.options, expires });
  }
}
