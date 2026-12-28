import 'reflect-metadata';
import { HiddenPrompt } from './hidden-prompt.js';
import { setPassword } from './set-password.js';

let prompt: HiddenPrompt | undefined;

try {
  const expiresAt = await setPassword(process.argv.slice(2), (question) => {
    if (!process.stdin.isTTY) {
      throw new Error('Run this command in a terminal, so it can ask');
    }
    prompt ??= new HiddenPrompt(process.stdin, process.stderr);
    return prompt.ask(question);
  });
  console.log(
    `The temporary password works until ${expiresAt.toLocaleString()}. ` +
      'The user has to replace it after logging in. All sessions of this account ended.',
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Failed');
  process.exitCode = 1;
} finally {
  prompt?.close();
}
