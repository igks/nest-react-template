import { ApiProperty } from '@nestjs/swagger';

export class Todo {
  @ApiProperty({ type: 'integer' })
  id!: number;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  done!: boolean;

  @ApiProperty()
  createdAt!: Date;
}

export class TodoPage {
  @ApiProperty({ type: [Todo] })
  items!: Todo[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass it as "cursor" for the next page. Null on the last one.',
  })
  nextCursor!: string | null;
}
