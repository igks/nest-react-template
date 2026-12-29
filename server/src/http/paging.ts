import { BadRequestException } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class ListQuery {
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;

  @ApiPropertyOptional({ description: '"nextCursor" of the previous page' })
  @IsOptional()
  @IsString()
  cursor?: string;
}

// The position of a row in a list, which is sorted by both fields.
export interface ListPosition {
  createdAt: Date;
  id: number;
}

export function encodeCursor({ createdAt, id }: ListPosition): string {
  return Buffer.from(`${createdAt.getTime()}_${id}`).toString('base64url');
}

export function readCursor(cursor?: string): ListPosition | undefined {
  if (cursor === undefined) {
    return undefined;
  }
  const plain = Buffer.from(cursor, 'base64url').toString();
  const match = /^(\d{1,14})_(\d{1,10})$/.exec(plain);
  if (!match) {
    throw new BadRequestException('Invalid cursor');
  }
  return { createdAt: new Date(Number(match[1])), id: Number(match[2]) };
}

// Expects one row more than the limit, to know whether there is a next page.
export function toPage<T extends ListPosition>(found: T[], limit: number) {
  const items = found.slice(0, limit);
  const last = items.at(-1);
  const more = found.length > limit && last !== undefined;
  return { items, nextCursor: more ? encodeCursor(last) : null };
}
