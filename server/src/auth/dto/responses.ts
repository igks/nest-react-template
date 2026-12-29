import { ApiProperty } from '@nestjs/swagger';

export class AccessTokenBody {
  @ApiProperty({ description: 'Valid for 10 minutes' })
  accessToken!: string;

  @ApiProperty({
    description:
      'The password is temporary. Until it is changed, this token only works for changing it and for logging out',
  })
  mustChangePassword!: boolean;
}

export class Account {
  @ApiProperty({ type: 'integer' })
  id!: number;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  createdAt!: Date;
}

const registrationMethods = ['link', 'password', 'closed'] as const;

export class Registration {
  @ApiProperty({
    enum: registrationMethods,
    description:
      'link: ask for a link by email first; password: register at once',
  })
  method!: (typeof registrationMethods)[number];
}
