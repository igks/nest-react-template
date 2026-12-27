import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Post,
  Req,
  Res,
  UnauthorizedException,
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
import { AccessTokenGuard, CurrentLogin } from './access-token.guard.js';
import { AccessTokens, type Login } from './access-tokens.js';
import { AuthService } from './auth.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { AccessTokenBody, Account } from './dto/responses.js';
import { RefreshCookie } from './refresh-cookie.js';
import { SameOriginGuard } from './same-origin.guard.js';
import type { Session } from './sessions.service.js';

@ApiDefaultResponse({ type: ErrorBody })
@Controller('auth')
@UseGuards(SameOriginGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly accessTokens: AccessTokens,
    private readonly cookie: RefreshCookie,
  ) {}

  @Post('register')
  @ApiCreatedResponse({ type: AccessTokenBody })
  async register(
    @Body() { email, password }: RegisterDto,
    @Ip() ip: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenBody> {
    const session = await this.auth.register(email, password, ip);
    await this.endCurrent(request);
    return this.answer(response, session);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AccessTokenBody })
  async login(
    @Body() { email, password }: LoginDto,
    @Ip() ip: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenBody> {
    const session = await this.auth.login(email, password, ip);
    await this.endCurrent(request);
    return this.answer(response, session);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AccessTokenBody })
  async refresh(
    @Ip() ip: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenBody> {
    const token = this.cookie.read(request);
    const session = token && (await this.auth.refresh(token, ip));
    if (!session) {
      this.cookie.clear(response);
      throw new UnauthorizedException('Login required');
    }
    return this.answer(response, session);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.endCurrent(request);
    this.cookie.clear(response);
  }

  @Post('logout-all')
  @UseGuards(AccessTokenGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiNoContentResponse()
  async logoutAll(
    @CurrentLogin() { userId }: Login,
    @Ip() ip: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logoutAll(userId, ip);
    this.cookie.clear(response);
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: Account })
  me(@CurrentLogin() { userId }: Login): Promise<Account> {
    return this.auth.account(userId);
  }

  @Post('change-password')
  @UseGuards(AccessTokenGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiNoContentResponse()
  changePassword(
    @CurrentLogin() login: Login,
    @Body() { currentPassword, newPassword }: ChangePasswordDto,
    @Ip() ip: string,
  ): Promise<void> {
    return this.auth.changePassword(login, currentPassword, newPassword, ip);
  }

  private async endCurrent(request: Request): Promise<void> {
    const token = this.cookie.read(request);
    if (token) {
      await this.auth.logout(token);
    }
  }

  private async answer(
    response: Response,
    { id, userId, token, expiresAt }: Session,
  ): Promise<AccessTokenBody> {
    const accessToken = await this.accessTokens.issue({
      userId,
      sessionId: id,
    });
    this.cookie.set(response, token, expiresAt);
    return { accessToken };
  }
}
