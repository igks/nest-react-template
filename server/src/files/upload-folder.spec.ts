import {
  chmodSync,
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppConfig, NodeEnv } from '../config/app-config.js';
import { UploadFolder } from './upload-folder.js';

describe('UploadFolder', () => {
  let parent: string;

  beforeEach(() => {
    parent = mkdtempSync(join(tmpdir(), 'upload-folder-'));
  });

  afterEach(() => {
    chmodSync(parent, 0o700);
    rmSync(parent, { recursive: true });
  });

  const start = (uploadDir: string, nodeEnv: NodeEnv) =>
    new UploadFolder({ nodeEnv, uploadDir } as AppConfig);

  it('is created in development, for this user only', () => {
    const folder = join(parent, 'a/uploads');
    start(folder, 'development');
    expect(statSync(folder).mode & 0o777).toBe(0o700);
  });

  it('is not created in production', () => {
    const folder = join(parent, 'uploads');
    expect(() => start(folder, 'production')).toThrow(
      'UPLOAD_DIR does not exist. Create the folder first.',
    );
    expect(existsSync(folder)).toBe(false);
  });

  it('must be a folder', () => {
    const file = join(parent, 'uploads');
    writeFileSync(file, '');
    expect(() => start(file, 'production')).toThrow(
      'UPLOAD_DIR is not a folder',
    );
  });

  it('must be writable', () => {
    chmodSync(parent, 0o500);
    expect(() => start(parent, 'production')).toThrow(
      'UPLOAD_DIR cannot be written by this user',
    );
  });

  it('can be used in production when it is there', () => {
    expect(() => start(parent, 'production')).not.toThrow();
  });
});
