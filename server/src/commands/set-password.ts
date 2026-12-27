import type { DataSource } from 'typeorm';
import { newPasswordProblem } from '../auth/new-password.js';
import { replacePassword } from '../auth/replace-password.js';
import { normalizeEmail } from '../users/email.js';
import { UserEntity } from '../users/user.entity.js';
import type { Terminal } from './terminal.js';

export async function setPassword(
  dataSource: DataSource,
  terminal: Pick<Terminal, 'ask' | 'askHidden'>,
): Promise<void> {
  const email = normalizeEmail(await terminal.ask('Email of the account: '));
  const user = await dataSource.getRepository(UserEntity).findOneBy({ email });
  if (!user) {
    throw new Error('No account has this email');
  }

  const password = await terminal.askHidden('New password (not shown): ');
  const problem = newPasswordProblem(password);
  if (problem) {
    throw new Error(`The password ${problem}`);
  }
  if ((await terminal.askHidden('The same password again: ')) !== password) {
    throw new Error('The two passwords are not the same');
  }
  await replacePassword(dataSource, user.id, password);
}
