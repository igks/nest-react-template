import { validate } from 'class-validator';
import { IsNewPassword } from '../auth/dto/new-password.js';
import { hashPassword } from '../auth/password-hasher.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import { PasswordResetsService } from '../password-resets/password-resets.service.js';
import { SessionsService } from '../sessions/sessions.service.js';
import { findAccount, runAccountCommand } from './account-command.js';
import { UsersService } from './users.service.js';

const lifetimeMs = 24 * 60 * 60 * 1000;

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

  return runAccountCommand(async (app) => {
    const users = app.get(UsersService, { strict: false });
    const passwordResets = app.get(PasswordResetsService, { strict: false });
    const sessions = app.get(SessionsService, { strict: false });
    const { id } = await findAccount(app, email);
    const passwordHash = await hashPassword(await askNewPassword(ask));
    const expiresAt = new Date(Date.now() + lifetimeMs);
    await app.get(UnitOfWork, { strict: false }).run(async () => {
      await users.setTemporaryPassword(id, passwordHash, expiresAt);
      await passwordResets.endAll(id);
      await sessions.endAll(id);
    });
    return expiresAt;
  });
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
