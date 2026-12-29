import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EnvReader } from './env-reader.js';
import { readUploadDir } from './upload-config.js';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

function read(nodeEnv: string, UPLOAD_DIR?: string): string {
  const reader = new EnvReader({ NODE_ENV: nodeEnv, UPLOAD_DIR });
  const uploadDir = readUploadDir(reader, nodeEnv);
  reader.finish();
  return uploadDir;
}

describe('the folder for uploads', () => {
  it('is another one in tests than in development', () => {
    expect(read('development')).toBe(path.join(repoRoot, 'uploads'));
    expect(read('test')).toBe(path.join(repoRoot, 'uploads-test'));
  });

  it('can be set, also below the repository', () => {
    expect(read('development', '/somewhere/else')).toBe('/somewhere/else');
    expect(read('development', 'mine')).toBe(path.join(repoRoot, 'mine'));
  });

  it('is required in production, as an absolute path', () => {
    expect(read('production', '/var/lib/app/uploads')).toBe(
      '/var/lib/app/uploads',
    );
    expect(() => read('production')).toThrow('UPLOAD_DIR is missing');
    expect(() => read('production', 'uploads')).toThrow(
      'UPLOAD_DIR must be an absolute path',
    );
  });
});
