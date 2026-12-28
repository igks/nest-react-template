import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { IsNotCommonPassword } from '../common-password.js';
import { IsNotContextWords } from '../context-words.js';

export function IsNewPassword(): PropertyDecorator {
  return applyDecorators(
    ApiProperty({ minLength: 12, maxLength: 128 }),
    IsString(),
    Length(12, 128),
    IsNotCommonPassword(),
    IsNotContextWords(),
  );
}
