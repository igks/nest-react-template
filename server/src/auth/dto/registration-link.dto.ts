import { IsAccountEmail } from './account-email.js';

export class RegistrationLinkDto {
  @IsAccountEmail()
  email!: string;
}
