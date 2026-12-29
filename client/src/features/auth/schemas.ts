import { z } from 'zod';
import type { components } from '@/lib/api-schema';

type Schemas = components['schemas'];

const email = z.email({
  pattern: z.regexes.unicodeEmail,
  error: 'Enter a valid email address.',
});

const newPassword = z.string().refine((password) => {
  const length = [...password].length;
  return length >= 12 && length <= 128;
}, 'Use 12 to 128 characters.');

export const loginSchema = z.object({
  email: z.string().min(1, 'Enter your email.'),
  password: z.string().min(1, 'Enter your password.'),
}) satisfies z.ZodType<Schemas['LoginDto']>;

export const registerSchema = z.object({
  email,
  password: newPassword,
}) satisfies z.ZodType<Schemas['RegisterDto']>;

export const completeRegistrationSchema = z.object({
  password: newPassword,
}) satisfies z.ZodType<Pick<Schemas['RegisterDto'], 'password'>>;

export const linkRequestSchema = z.object({
  email,
}) satisfies z.ZodType<
  Schemas['ForgotPasswordDto'] & Schemas['RegistrationLinkDto']
>;

export const resetPasswordSchema = z.object({
  newPassword,
}) satisfies z.ZodType<Pick<Schemas['ResetPasswordDto'], 'newPassword'>>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword,
}) satisfies z.ZodType<Schemas['ChangePasswordDto']>;
