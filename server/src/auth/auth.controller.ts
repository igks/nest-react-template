import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiDefaultResponse,
  ApiNoContentResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ErrorBody } from '../http/error-filter.js';
import type { Session } from '../sessions/sessions.service.js';
import { AccessTokens } from './access-tokens.js';
import { AuthService } from './auth.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { AccessTokenBody, Account } from './dto/responses.js';
import { CurrentUserId, LoginGuard } from './login.guard.js';
import { RefreshCookie } from './refresh-cookie.js';

@ApiDefaultResponse({ type: ErrorBody })
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly accessTokens: AccessTokens,
    private readonly cookie: RefreshCookie,
  ) {}

  @Post('register')
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: AccessTokenBody })
  async register(
    @Body() { email, password }: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenBody> {
    const session = await this.auth.register(email, password);
    return this.answer(response, session);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AccessTokenBody })
  async login(
    @Body() { email, password }: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenBody> {
    const session = await this.auth.login(email, password);
    return this.answer(response, session);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AccessTokenBody })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenBody> {
    const current = this.cookie.read(request) ?? '';
    const session = await this.auth.refresh(current);
    return this.answer(response, session);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const current = this.cookie.read(request) ?? '';
    await this.auth.logout(current);
    this.cookie.clear(response);
  }

  @Post('logout-all')
  @UseGuards(LoginGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiNoContentResponse()
  async logoutAll(
    @CurrentUserId() userId: number,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logoutAll(userId);
    this.cookie.clear(response);
  }

  @Post('change-password')
  @UseGuards(LoginGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiNoContentResponse()
  async changePassword(
    @CurrentUserId() userId: number,
    @Body() { currentPassword, newPassword }: ChangePasswordDto,
    @Req() request: Request,
  ): Promise<void> {
    const token = this.cookie.read(request) ?? '';
    await this.auth.changePassword(userId, token, currentPassword, newPassword);
  }

  @Get('me')
  @UseGuards(LoginGuard)
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @ApiOkResponse({ type: Account })
  me(@CurrentUserId() userId: number): Promise<Account> {
    return this.auth.account(userId);
  }

  private async answer(
    response: Response,
    { userId, token, expiresAt }: Session,
  ): Promise<AccessTokenBody> {
    const accessToken = await this.accessTokens.issue(userId);
    this.cookie.set(response, token, expiresAt);
    return { accessToken };
  }
}
