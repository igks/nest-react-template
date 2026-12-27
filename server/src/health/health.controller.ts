import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiDefaultResponse,
  ApiOkResponse,
  ApiProperty,
} from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Public } from '../auth/public.js';
import { ErrorBody } from '../http/error-filter.js';

const databaseTimeoutMs = 2_000;

class HealthStatus {
  @ApiProperty({ enum: ['ok'] })
  status!: 'ok';
}

@ApiDefaultResponse({ type: ErrorBody })
@Controller('health')
@Public(true)
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  // The process is up. Says nothing about MySQL, so an outage there does not
  // make a process manager restart a healthy API.
  @Get('live')
  @ApiOkResponse({ type: HealthStatus })
  live(): HealthStatus {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOkResponse({ type: HealthStatus })
  async ready(): Promise<HealthStatus> {
    try {
      await withTimeout(this.dataSource.query('SELECT 1'));
    } catch (cause) {
      throw new ServiceUnavailableException('Service unavailable', { cause });
    }
    return { status: 'ok' };
  }
}

async function withTimeout(query: Promise<unknown>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('MySQL did not answer in time')),
      databaseTimeoutMs,
    );
  });
  try {
    await Promise.race([query, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
