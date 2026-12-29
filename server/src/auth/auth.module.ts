import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MailModule } from '../mail/mail.module.js';
import { PasswordResetsModule } from '../password-resets/password-resets.module.js';
import { SessionsModule } from '../sessions/sessions.module.js';
import { UsersModule } from '../users/users.module.js';
import { AccessTokens } from './access-tokens.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { ForgotPasswordService } from './forgot-password.service.js';
import { LoginGuard } from './login.guard.js';
import { LoginLimits } from './login-limits.js';
import { RefreshCookie } from './refresh-cookie.js';
import { ResetLinkLimits } from './reset-link-limits.js';
import { ResetPasswordService } from './reset-password.service.js';

@Module({
  imports: [MailModule, PasswordResetsModule, SessionsModule, UsersModule],
  controllers: [AuthController],
  providers: [
    AccessTokens,
    AuthService,
    ForgotPasswordService,
    LoginLimits,
    RefreshCookie,
    ResetLinkLimits,
    ResetPasswordService,
    { provide: APP_GUARD, useClass: LoginGuard },
  ],
})
export class AuthModule {}
