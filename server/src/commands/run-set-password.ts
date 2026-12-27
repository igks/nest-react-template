import dataSource from '../database/data-source.js';
import { setPassword } from './set-password.js';
import { Terminal } from './terminal.js';

async function run(): Promise<void> {
  if (process.argv.length > 2) {
    throw new Error(
      'This command takes no arguments; it asks for the password. If you typed a password, remove it from your shell history.',
    );
  }
  if (!process.stdin.isTTY) {
    throw new Error('Run this command in a terminal');
  }
  await dataSource.initialize();
  const terminal = new Terminal(process.stdin, process.stdout, true);
  try {
    await setPassword(dataSource, terminal);
  } finally {
    terminal.close();
    await dataSource.destroy();
  }
}

try {
  await run();
  console.log('Password changed. All sessions of this account have ended.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
