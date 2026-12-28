import 'reflect-metadata';
import { endSessions } from './end-sessions.js';

try {
  await endSessions(process.argv.slice(2));
  console.log(
    'The sessions ended. Access tokens that were already given out keep working for up to 10 minutes.',
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Failed');
  process.exitCode = 1;
}
