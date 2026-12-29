import { ApiProperty } from '@nestjs/swagger';

export class StoredFile {
  @ApiProperty({ type: 'integer' })
  id!: number;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  type!: string;

  @ApiProperty({ type: 'integer', description: 'In bytes' })
  size!: number;

  @ApiProperty()
  createdAt!: Date;
}

export class FilePage {
  @ApiProperty({ type: [StoredFile] })
  items!: StoredFile[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass it as "cursor" for the next page. Null on the last one.',
  })
  nextCursor!: string | null;

  @ApiProperty({ type: 'integer' })
  usedBytes!: number;

  @ApiProperty({ type: 'integer' })
  maxBytes!: number;
}
