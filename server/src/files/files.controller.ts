import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiDefaultResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUserId } from '../auth/login.guard.js';
import { ErrorBody } from '../http/error-filter.js';
import { ListQuery } from '../http/paging.js';
import { FilePage, StoredFile } from './file.js';
import { FilesService } from './files.service.js';
import {
  notOneFile,
  ReceiveUpload,
  type Upload,
} from './receive-upload.interceptor.js';

const fileId = new ParseIntPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const binary = { type: 'string', format: 'binary' } as const;

@ApiDefaultResponse({ type: ErrorBody })
@ApiBearerAuth()
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Get()
  @ApiOkResponse({ type: FilePage })
  list(
    @CurrentUserId() userId: number,
    @Query() query: ListQuery,
  ): Promise<FilePage> {
    return this.files.list(userId, query);
  }

  @Post()
  @UseInterceptors(ReceiveUpload)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: binary },
      required: ['file'],
    },
  })
  @ApiCreatedResponse({ type: StoredFile })
  add(
    @CurrentUserId() userId: number,
    @UploadedFile() upload: Upload | undefined,
  ): Promise<StoredFile> {
    if (!upload) {
      throw notOneFile();
    }
    return this.files.add(userId, upload);
  }

  @Get(':id/content')
  @ApiProduces('application/octet-stream')
  @ApiOkResponse({ schema: binary })
  async download(
    @CurrentUserId() userId: number,
    @Param('id', fileId) id: number,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { file, content } = await this.files.open(userId, id);
    response.attachment(file.name);
    response.setHeader('Content-Type', file.type);
    response.setHeader('Cache-Control', 'no-store');
    return new StreamableFile(content.createReadStream(), {
      length: file.size,
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(
    @CurrentUserId() userId: number,
    @Param('id', fileId) id: number,
  ): Promise<void> {
    return this.files.remove(userId, id);
  }
}
