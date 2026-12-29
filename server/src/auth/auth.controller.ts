import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Ip,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiDefaultResponse,
  ApiNoContentResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ErrorBody } from '../http/error-filter.js';
import { AccessTokens } from './access-tokens.js';
import { AuthService, type Login } from './auth.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { RegistrationLinkDto } from './dto/registration-link.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { AccessTokenBody, Account, Registration } from './dto/responses.js';
import { ForgotPasswordService } from './forgot-password.service.js';
import { CurrentUserId } from './login.guard.js';
import { Public } from './public.js';
import { RefreshGuard, RefreshToken } from './refresh.guard.js';
import { RefreshCookie } from './refresh-cookie.js';
import { RegistrationLinkService } from './registration-link.service.js';
import { ResetPasswordService } from './reset-password.service.js';
import { SameOrigin } from './same-origin.js';
import { AllowTemporaryPassword } from './temporary-password.js';

@ApiDefaultResponse({ type: ErrorBody })
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly registrationLinks: RegistrationLinkService,
    private readonly forgotPasswords: ForgotPasswordService,
    private readonly resetPasswords: ResetPasswordService,
    private readonly accessTokens: AccessTokens,
    private readonly cookie: RefreshCookie,
  ) {}

  @Get('registration')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: Registration })
  registration(): Registration {
    return this.auth.registration();
  }

  @Post('registration-link')
  @Public()
  @SameOrigin()
  @HttpCode(HttpStatus.ACCEPTED)
  @Header('Cache-Control', 'no-store')
  @ApiAcceptedResponse({
    description:
      'A mail is on its way: a link to register, or a note that this email has an account',
  })
  sendRegistrationLink(
    @Body() { email }: RegistrationLinkDto,
    @Ip() ip: string,
  ): void {
    this.registrationLinks.request(email, ip);
  }

  @Post('register')
  @Public()
  @SameOrigin()
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: AccessTokenBody })
  async register(
    @Body() { email, password, token }: RegisterDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenBody> {
    const session = await this.auth.register(
      email,
      password,
      token,
      this.cookie.read(request),
    );
    return this.answer(response, session);
  }

  @Post('login')
  @Public()
  @SameOrigin()
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AccessTokenBody })
  async login(
    @Body() { email, password }: LoginDto,
    @Ip() ip: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenBody> {
    const session = await this.auth.login(
      email,
      password,
      ip,
      this.cookie.read(request),
    );
    return this.answer(response, session);
  }

  @Post('forgot-password')
  @Public()
  @SameOrigin()
  @HttpCode(HttpStatus.ACCEPTED)
  @Header('Cache-Control', 'no-store')
  @ApiAcceptedResponse({
    description: 'A link is on its way if this email has an account',
  })
  forgotPassword(@Body() { email }: ForgotPasswordDto, @Ip() ip: string): void {
    this.forgotPasswords.request(email, ip);
  }

  @Post('reset-password')
  @Public()
  @SameOrigin()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  @ApiNoContentResponse()
  async resetPassword(
    @Body() { token, newPassword }: ResetPasswordDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.resetPasswords.reset(token, newPassword);
    this.cookie.clear(response);
  }

  @Post('refresh')
  @Public()
  @SameOrigin()
  @UseGuards(RefreshGuard)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AccessTokenBody })
  async refresh(
    @RefreshToken() token: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenBody> {
    const session = await this.auth.refresh(token);
    return this.answer(response, session);
  }

  @Post('logout')
  @AllowTemporaryPassword()
  @SameOrigin()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiNoContentResponse()
  async logout(
    @CurrentUserId() userId: number,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const current = this.cookie.read(request) ?? '';
    await this.auth.logout(userId, current);
    this.cookie.clear(response);
  }

  @Post('logout-all')
  @AllowTemporaryPassword()
  @SameOrigin()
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
  @AllowTemporaryPassword()
  @SameOrigin()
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
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @ApiOkResponse({ type: Account })
  me(@CurrentUserId() userId: number): Promise<Account> {
    return this.auth.account(userId);
  }

  private async answer(
    response: Response,
    { userId, token, expiresAt, mustChangePassword }: Login,
  ): Promise<AccessTokenBody> {
    const accessToken = await this.accessTokens.issue(
      userId,
      mustChangePassword,
    );
    this.cookie.set(response, token, expiresAt);
    return { accessToken, mustChangePassword };
  }
}
