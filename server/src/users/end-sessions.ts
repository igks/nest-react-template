import { UnitOfWork } from '../database/unit-of-work.js';
import { PasswordResetsService } from '../password-resets/password-resets.service.js';
import { SessionsService } from '../sessions/sessions.service.js';
import { findAccount, runAccountCommand } from './account-command.js';

export async function endSessions(args: string[]): Promise<void> {
  const [who] = args;
  const everybody = who === '--all';
  if (!who || args.length > 1 || (who.startsWith('-') && !everybody)) {
    throw new Error(
      'Give one email, or --all for every account:\n' +
        'npm run user:end-sessions -- <email>\n' +
        'npm run user:end-sessions -- --all',
    );
  }

  await runAccountCommand(async (app) => {
    const passwordResets = app.get(PasswordResetsService, { strict: false });
    const sessions = app.get(SessionsService, { strict: false });
    const unitOfWork = app.get(UnitOfWork, { strict: false });
    if (everybody) {
      return unitOfWork.run(async () => {
        await passwordResets.endEverybodys();
        await sessions.endEverybodys();
      });
    }
    const { id } = await findAccount(app, who);
    return unitOfWork.run(async () => {
      await passwordResets.endAll(id);
      await sessions.endAll(id);
    });
  });
}
