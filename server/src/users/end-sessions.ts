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
    const sessions = app.get(SessionsService, { strict: false });
    if (everybody) {
      return sessions.endEverybodys();
    }
    const { id } = await findAccount(app, who);
    return sessions.endAll(id);
  });
}
