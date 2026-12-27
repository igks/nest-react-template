import { ApiProperty } from '@nestjs/swagger';

export class AccessTokenBody {
  @ApiProperty({ description: 'Valid for 10 minutes' })
  accessToken!: string;
}

export class Account {
  @ApiProperty({ type: 'integer' })
  id!: number;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  createdAt!: Date;
}
