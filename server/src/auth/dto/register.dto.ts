import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, MaxLength, ValidateIf } from 'class-validator';
import { IsAccountEmail } from './account-email.js';
import { IsNewPassword } from './new-password.js';

export class RegisterDto {
  @IsAccountEmail()
  email!: string;

  @IsNewPassword()
  password!: string;

  @ApiPropertyOptional({
    maxLength: 128,
    description: 'From the link in the mail, when emails are verified',
  })
  @ValidateIf((_body, token) => token !== undefined)
  @IsString()
  @MaxLength(128)
  token?: string;
}
