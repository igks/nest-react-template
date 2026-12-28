import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { validate } from 'class-validator';
import { IsNewPassword } from '../auth/dto/new-password.js';
import { hashPassword } from '../auth/password-hasher.js';
import { loadDatabaseConfig } from '../config/load-config.js';
import { databaseOptions } from '../database/database-options.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import { UnitOfWorkModule } from '../database/unit-of-work.module.js';
import { SessionsModule } from '../sessions/sessions.module.js';
import { SessionsService } from '../sessions/sessions.service.js';
import { UsersModule } from './users.module.js';
import { UsersService } from './users.service.js';

const lifetimeMs = 24 * 60 * 60 * 1000;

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
    SessionsModule,
  ],
})
class SetPasswordModule {}

class NewPassword {
  @IsNewPassword()
  password!: string;
}

export async function setPassword(
  args: string[],
  ask: (question: string) => Promise<string>,
): Promise<Date> {
  const [email] = args;
  if (!email || args.length > 1 || email.startsWith('-')) {
    throw new Error(
      'Give only the email: npm run user:set-password -- <email>\n' +
        'The command asks for the password. If you typed one here, do not use it: it can be in your shell history.',
    );
  }

  const app = await NestFactory.createApplicationContext(SetPasswordModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const users = app.get(UsersService, { strict: false });
    const sessions = app.get(SessionsService, { strict: false });
    const user = await users.findByEmail(email);
    if (!user) {
      throw new Error('No account has this email');
    }
    const passwordHash = await hashPassword(await askNewPassword(ask));
    const expiresAt = new Date(Date.now() + lifetimeMs);
    await app.get(UnitOfWork, { strict: false }).run(async () => {
      await users.setTemporaryPassword(user.id, passwordHash, expiresAt);
      await sessions.endAll(user.id);
    });
    return expiresAt;
  } finally {
    await app.close();
  }
}

async function askNewPassword(
  ask: (question: string) => Promise<string>,
): Promise<string> {
  const password = await ask('Temporary password: ');
  const errors = await validate(Object.assign(new NewPassword(), { password }));
  if (errors.length > 0) {
    const reasons = errors.flatMap(({ constraints }) =>
      Object.values(constraints ?? {}),
    );
    throw new Error(`The ${reasons.join('. The ')}`);
  }
  if ((await ask('The same password again: ')) !== password) {
    throw new Error('The passwords are not the same');
  }
  return password;
}
