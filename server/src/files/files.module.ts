import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module.js';
import { FileCleanup } from './file-cleanup.js';
import { FileEntity } from './file.entity.js';
import { FilesController } from './files.controller.js';
import { FilesService } from './files.service.js';
import { UploadFolder } from './upload-folder.js';

@Module({
  imports: [TypeOrmModule.forFeature([FileEntity]), UsersModule],
  controllers: [FilesController],
  providers: [FileCleanup, FilesService, UploadFolder],
})
export class FilesModule {}
