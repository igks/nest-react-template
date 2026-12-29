import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { FileEntity } from './file.entity.js';
import { UploadFolder } from './upload-folder.js';

const hour = 60 * 60 * 1000;
const batchSize = 500;

@Injectable()
export class FileCleanup {
  constructor(
    @InjectRepository(FileEntity)
    private readonly files: Repository<FileEntity>,
    private readonly folder: UploadFolder,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, {
    name: 'file-cleanup',
    waitForCompletion: true,
  })
  async run(): Promise<void> {
    await this.removeWithoutRow();
  }

  async removeWithoutRow(now = Date.now()): Promise<void> {
    const old = await this.folder.filesUnchangedSince(now - hour);
    for (let start = 0; start < old.length; start += batchSize) {
      const batch = old.slice(start, start + batchSize);
      const rows = await this.files.find({
        select: { id: true, storageName: true },
        where: { storageName: In(batch.map((file) => file.storageName)) },
      });
      const known = new Set(rows.map((row) => row.storageName));
      for (const file of batch) {
        if (!file.complete || !known.has(file.storageName)) {
          await this.folder.removeFile(file);
        }
      }
    }
  }
}
