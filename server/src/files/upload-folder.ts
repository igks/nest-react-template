import { randomUUID } from 'node:crypto';
import { accessSync, constants, mkdirSync, statSync } from 'node:fs';
import {
  type FileHandle,
  open,
  readdir,
  rename,
  rm,
  stat,
  statfs,
} from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';

const ownName = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(\.part)?$/;

export interface FileOnDisk {
  fileName: string;
  storageName: string;
  complete: boolean;
}

@Injectable()
export class UploadFolder {
  private readonly folder: string;

  constructor({ nodeEnv, uploadDir }: AppConfig) {
    this.folder = uploadDir;
    if (nodeEnv !== 'production') {
      mkdirSync(uploadDir, { recursive: true, mode: 0o700 });
    }
    checkFolder(uploadDir);
  }

  async receive(
    content: Readable,
  ): Promise<{ storageName: string; size: number }> {
    const storageName = randomUUID();
    const handle = await open(this.partPath(storageName), 'wx', 0o600);
    const file = handle.createWriteStream();
    try {
      await pipeline(content, file);
    } catch (error) {
      await this.discard(storageName);
      throw error;
    }
    return { storageName, size: file.bytesWritten };
  }

  partPath(storageName: string): string {
    return `${this.pathOf(storageName)}.part`;
  }

  keep(storageName: string): Promise<void> {
    return rename(this.partPath(storageName), this.pathOf(storageName));
  }

  async discard(storageName: string): Promise<void> {
    await rm(this.partPath(storageName), { force: true });
    await this.remove(storageName);
  }

  remove(storageName: string): Promise<void> {
    return rm(this.pathOf(storageName), { force: true });
  }

  async open(storageName: string): Promise<FileHandle | null> {
    try {
      return await open(this.pathOf(storageName));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  async freeBytes(): Promise<number> {
    const { bavail, bsize } = await statfs(this.folder);
    return bavail * bsize;
  }

  async filesUnchangedSince(time: number): Promise<FileOnDisk[]> {
    const files: FileOnDisk[] = [];
    for (const fileName of await readdir(this.folder)) {
      const [, storageName, part] = ownName.exec(fileName) ?? [];
      if (storageName && (await this.lastChange(fileName)) < time) {
        files.push({ fileName, storageName, complete: !part });
      }
    }
    return files;
  }

  removeFile({ fileName }: FileOnDisk): Promise<void> {
    return rm(path.join(this.folder, fileName), { force: true });
  }

  private async lastChange(fileName: string): Promise<number> {
    try {
      return (await stat(path.join(this.folder, fileName))).ctimeMs;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return Infinity;
      }
      throw error;
    }
  }

  private pathOf(storageName: string): string {
    if (!ownName.test(storageName)) {
      throw new Error('Not the name of a stored file');
    }
    return path.join(this.folder, path.basename(storageName));
  }
}

function checkFolder(folder: string): void {
  const stats = statSync(folder, { throwIfNoEntry: false });
  if (!stats) {
    throw new Error('UPLOAD_DIR does not exist. Create the folder first.');
  }
  if (!stats.isDirectory()) {
    throw new Error('UPLOAD_DIR is not a folder');
  }
  try {
    accessSync(folder, constants.R_OK | constants.W_OK | constants.X_OK);
  } catch (cause) {
    throw new Error('UPLOAD_DIR cannot be written by this user', { cause });
  }
}
