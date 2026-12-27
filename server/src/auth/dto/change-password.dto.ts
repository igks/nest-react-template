import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { IsNewPassword, passwordLength } from '../new-password.js';

export class ChangePasswordDto {
  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @MaxLength(1000)
  currentPassword!: string;

  @ApiProperty({
    minLength: passwordLength.min,
    maxLength: passwordLength.max,
  })
  @IsNewPassword()
  newPassword!: string;
}
