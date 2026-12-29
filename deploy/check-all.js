import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

const parts = readdirSync(import.meta.dirname).filter((part) =>
  existsSync(path.join(import.meta.dirname, part, 'check.js')),
);

for (const [index, part] of parts.entries()) {
  console.log(`\n=== ${part} (${index + 1} of ${parts.length})`);
  const script = path.join(import.meta.dirname, part, 'check.js');
  const { status } = spawnSync(process.execPath, [script, '--once'], {
    stdio: 'inherit',
  });
  if (status !== 0) {
    console.error(`\nFAILED: ${part}. Do not deploy.`);
    process.exit(1);
  }
}
console.log(`\nAll ${parts.length} parts passed: ${parts.join(', ')}`);
