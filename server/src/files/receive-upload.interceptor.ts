import type { Readable } from 'node:stream';
import {
  BadRequestException,
  type CallHandler,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  type NestInterceptor,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { StorageEngine } from 'multer';
import { catchError, from, mergeAll, type Observable } from 'rxjs';
import { userIdOf } from '../auth/login.guard.js';
import { maxFileBytes, minFreeBytes } from './file-limits.js';
import { cleanName } from './file-name.js';
import { hasAllowedExtension } from './file-types.js';
import { UploadFolder } from './upload-folder.js';

export interface Upload {
  originalname: string;
  size: number;
  storageName: string;
}

const refusals: Partial<Record<number, string>> = {
  [HttpStatus.CONFLICT]: 'space',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'size',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'type',
  [HttpStatus.INSUFFICIENT_STORAGE]: 'space',
};

@Injectable()
export class ReceiveUpload implements NestInterceptor {
  private readonly securityLog = new Logger('Security');
  private readonly multer: NestInterceptor;

  constructor(private readonly folder: UploadFolder) {
    const Multer = FileInterceptor('file', {
      storage: storageIn(folder),
      limits: { files: 1, fields: 0, fileSize: maxFileBytes },
      defParamCharset: 'utf8',
      fileFilter: (_request, file, done) => {
        const name = cleanName(file.originalname);
        if (!name) {
          return done(invalid('name must have 1 to 255 characters'), false);
        }
        if (!hasAllowedExtension(name)) {
          return done(typeNotAllowed(), false);
        }
        file.originalname = name;
        done(null, true);
      },
    });
    this.multer = new Multer();
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    return from(this.receive(context, next)).pipe(
      mergeAll(),
      catchError((error: unknown) => {
        this.logRefusal(request, error);
        throw error;
      }),
    );
  }

  private async receive(context: ExecutionContext, next: CallHandler) {
    if ((await this.folder.freeBytes()) - maxFileBytes < minFreeBytes) {
      throw new HttpException(
        'There is no space for files right now',
        HttpStatus.INSUFFICIENT_STORAGE,
      );
    }
    try {
      return await this.multer.intercept(context, next);
    } catch (error) {
      throw explain(error, context.switchToHttp().getRequest<Request>());
    }
  }

  private logRefusal(request: Request, error: unknown): void {
    const reason =
      error instanceof HttpException && refusals[error.getStatus()];
    if (reason) {
      const userId = userIdOf(request);
      this.securityLog.warn({ event: 'upload refused', userId, reason });
    }
  }
}

function storageIn(folder: UploadFolder): StorageEngine {
  return {
    _handleFile(_request, file, done) {
      folder.receive(file.stream as Readable).then(
        (received) => done(null, received),
        (error: unknown) => done(error),
      );
    },
    _removeFile(_request, file, done) {
      const { storageName } = file as unknown as Upload;
      folder.discard(storageName).then(() => done(null), done);
    },
  };
}

function explain(error: unknown, request: Request): unknown {
  if (request.destroyed && !request.readableEnded) {
    return new BadRequestException('The upload was broken off');
  }
  if (!(error instanceof HttpException) || !error.cause) {
    return error;
  }
  return error.getStatus() === HttpStatus.PAYLOAD_TOO_LARGE
    ? new PayloadTooLargeException('The file is larger than 10 MB')
    : notOneFile();
}

export function notOneFile(): BadRequestException {
  return invalid('send exactly one file, in the field "file"');
}

function invalid(detail: string): BadRequestException {
  return new BadRequestException([detail]);
}

export function typeNotAllowed(): UnsupportedMediaTypeException {
  return new UnsupportedMediaTypeException(
    'Only JPEG, PNG, WebP and PDF files are allowed',
  );
}
