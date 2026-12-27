import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SessionsModule } from '../sessions/sessions.module.js';
import { UsersModule } from '../users/users.module.js';
import { AccessTokens } from './access-tokens.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { LoginGuard } from './login.guard.js';
import { LoginLimits } from './login-limits.js';
import { RefreshCookie } from './refresh-cookie.js';

@Module({
  imports: [SessionsModule, UsersModule],
  controllers: [AuthController],
  providers: [
    AccessTokens,
    AuthService,
    LoginLimits,
    RefreshCookie,
    { provide: APP_GUARD, useClass: LoginGuard },
  ],
})
export class AuthModule {}
