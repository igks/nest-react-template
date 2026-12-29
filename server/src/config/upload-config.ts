import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EnvReader } from './env-reader.js';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

export function readUploadDir(reader: EnvReader, nodeEnv: string): string {
  if (!reader.production) {
    const fallback = nodeEnv === 'test' ? 'uploads-test' : 'uploads';
    return path.resolve(repoRoot, reader.optional('UPLOAD_DIR') ?? fallback);
  }
  const uploadDir = reader.required('UPLOAD_DIR');
  if (uploadDir && !path.isAbsolute(uploadDir)) {
    reader.fail(
      'UPLOAD_DIR',
      'must be an absolute path, such as /var/lib/app/uploads',
    );
  }
  return uploadDir;
}
