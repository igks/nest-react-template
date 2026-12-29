import { type INestApplicationContext, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { loadDatabaseConfig } from '../config/load-config.js';
import { databaseOptions } from '../database/database-options.js';
import { UnitOfWorkModule } from '../database/unit-of-work.module.js';
import { PasswordResetsModule } from '../password-resets/password-resets.module.js';
import { SessionsModule } from '../sessions/sessions.module.js';
import type { UserEntity } from './user.entity.js';
import { UsersModule } from './users.module.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: async () => ({
        ...(await databaseOptions(loadDatabaseConfig())),
        retryAttempts: 0,
      }),
    }),
    UnitOfWorkModule,
    UsersModule,
    PasswordResetsModule,
    SessionsModule,
  ],
})
class AccountCommandModule {}

export async function runAccountCommand<T>(
  command: (app: INestApplicationContext) => Promise<T>,
): Promise<T> {
  const app = await NestFactory.createApplicationContext(AccountCommandModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    return await command(app);
  } finally {
    await app.close();
  }
}

export async function findAccount(
  app: INestApplicationContext,
  email: string,
): Promise<UserEntity> {
  const user = await app
    .get(UsersService, { strict: false })
    .findByEmail(email);
  if (!user) {
    throw new Error('No account has this email');
  }
  return user;
}
