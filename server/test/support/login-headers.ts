import type { INestApplication } from '@nestjs/common';
import { AccessTokens } from '../../src/auth/access-tokens.js';

export async function loginHeaders(
  app: INestApplication,
  userId: number,
): Promise<Record<string, string>> {
  const accessToken = await app.get(AccessTokens).issue(userId);
  return { Authorization: `Bearer ${accessToken}` };
}
