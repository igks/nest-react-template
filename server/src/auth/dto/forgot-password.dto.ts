import { IsAccountEmail } from './account-email.js';

export class ForgotPasswordDto {
  @IsAccountEmail()
  email!: string;
}
