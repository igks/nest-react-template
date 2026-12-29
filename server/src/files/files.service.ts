import type { FileHandle } from 'node:fs/promises';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UnitOfWork } from '../database/unit-of-work.js';
import { type ListQuery, readCursor, toPage } from '../http/paging.js';
import { UsersService } from '../users/users.service.js';
import { maxFilesPerUser, maxUserBytes } from './file-limits.js';
import { readFileType } from './file-types.js';
import type { FilePage, StoredFile } from './file.js';
import { FileEntity } from './file.entity.js';
import { typeNotAllowed, type Upload } from './receive-upload.interceptor.js';
import { UploadFolder } from './upload-folder.js';

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    @InjectRepository(FileEntity)
    private readonly ownRepository: Repository<FileEntity>,
    private readonly unitOfWork: UnitOfWork,
    private readonly users: UsersService,
    private readonly folder: UploadFolder,
  ) {}

  private get files(): Repository<FileEntity> {
    return this.unitOfWork.repositoryFor(this.ownRepository);
  }

  async list(userId: number, { limit, cursor }: ListQuery): Promise<FilePage> {
    const after = readCursor(cursor);
    const query = this.files
      .createQueryBuilder('file')
      .where('file.userId = :userId', { userId })
      .orderBy('file.createdAt', 'DESC')
      .addOrderBy('file.id', 'DESC')
      .limit(limit + 1);
    if (after) {
      query
        .andWhere('file.createdAt <= :createdAt', after)
        .andWhere('(file.createdAt < :createdAt OR file.id < :id)', after);
    }
    const found = (await query.getMany()).map(toStoredFile);
    const { bytes } = await this.used(userId);
    return {
      ...toPage(found, limit),
      usedBytes: bytes,
      maxBytes: maxUserBytes,
    };
  }

  async add(userId: number, upload: Upload): Promise<StoredFile> {
    const { originalname: name, size, storageName } = upload;
    try {
      const path = this.folder.partPath(storageName);
      const type = await readFileType(name, path);
      if (!type) {
        throw typeNotAllowed();
      }
      return await this.unitOfWork.run(async () => {
        await this.users.lock(userId);
        await this.checkSpace(userId, size);
        const { id } = await this.files.save({
          ...{ userId, createdBy: userId },
          ...{ name, type, size, storageName },
        });
        await this.folder.keep(storageName);
        return toStoredFile(await this.files.findOneByOrFail({ id }));
      });
    } catch (error) {
      await this.folder.discard(storageName);
      throw error;
    }
  }

  async open(
    userId: number,
    id: number,
  ): Promise<{ file: FileEntity; content: FileHandle }> {
    const file = await this.find(userId, id);
    const content = await this.folder.open(file.storageName);
    if (!content) {
      this.logger.error({ event: 'file is missing on the disk', fileId: id });
      throw new NotFoundException('This file is missing on the server');
    }
    return { file, content };
  }

  async remove(userId: number, id: number): Promise<void> {
    const { storageName } = await this.find(userId, id);
    await this.files.delete({ id, userId });
    try {
      await this.folder.remove(storageName);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      this.logger.warn({ event: 'file stays on the disk', fileId: id, code });
    }
  }

  private async find(userId: number, id: number): Promise<FileEntity> {
    const file = await this.files.findOneBy({ id, userId });
    if (!file) {
      throw new NotFoundException('File not found');
    }
    return file;
  }

  private async checkSpace(userId: number, size: number): Promise<void> {
    const { bytes, count } = await this.used(userId);
    if (bytes + size > maxUserBytes || count >= maxFilesPerUser) {
      throw new ConflictException(
        'You have no space left. Delete some files first.',
      );
    }
  }

  private async used(
    userId: number,
  ): Promise<{ bytes: number; count: number }> {
    const [bytes, count] = await Promise.all([
      this.files.sum('size', { userId }),
      this.files.countBy({ userId }),
    ]);
    return { bytes: Number(bytes ?? 0), count };
  }
}

function toStoredFile(file: FileEntity): StoredFile {
  const { id, name, type, size, createdAt } = file;
  return { id, name, type, size, createdAt };
}
