import { IsAccountEmail } from './account-email.js';
import { IsNewPassword } from './new-password.js';

export class RegisterDto {
  @IsAccountEmail()
  email!: string;

  @IsNewPassword()
  password!: string;
}
