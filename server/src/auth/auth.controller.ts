import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiDefaultResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ErrorBody } from '../http/error-filter.js';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { RefreshCookie } from './refresh-cookie.js';

@ApiDefaultResponse({ type: ErrorBody })
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookie: RefreshCookie,
  ) {}

  @Post('register')
  @ApiCreatedResponse()
  async register(
    @Body() { email, password }: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const { token, expiresAt } = await this.auth.register(email, password);
    this.cookie.set(response, token, expiresAt);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse()
  async login(
    @Body() { email, password }: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const { token, expiresAt } = await this.auth.login(email, password);
    this.cookie.set(response, token, expiresAt);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse()
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const current = this.cookie.read(request) ?? '';
    const { token, expiresAt } = await this.auth.refresh(current);
    this.cookie.set(response, token, expiresAt);
  }
}
