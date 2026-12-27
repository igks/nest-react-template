import { Injectable } from '@nestjs/common';
import { errors, jwtVerify, SignJWT } from 'jose';
import { AppConfig } from '../config/app-config.js';

const algorithm = 'HS256';
const type = 'at+jwt';

@Injectable()
export class AccessTokens {
  constructor(private readonly config: AppConfig) {}

  issue(userId: number): Promise<string> {
    const { appOrigin, accessTokenKeys } = this.config;
    return new SignJWT()
      .setProtectedHeader({ alg: algorithm, typ: type })
      .setSubject(String(userId))
      .setIssuer(appOrigin)
      .setAudience(appOrigin)
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(accessTokenKeys[0]!);
  }

  async verify(token: string): Promise<number | undefined> {
    for (const key of this.config.accessTokenKeys) {
      try {
        return await this.userIdFrom(token, key);
      } catch (error) {
        if (error instanceof errors.JWSSignatureVerificationFailed) {
          continue;
        }
        if (error instanceof errors.JOSEError) {
          return undefined;
        }
        throw error;
      }
    }
    return undefined;
  }

  private async userIdFrom(
    token: string,
    key: Uint8Array,
  ): Promise<number | undefined> {
    const { appOrigin } = this.config;
    const { payload } = await jwtVerify(token, key, {
      algorithms: [algorithm],
      typ: type,
      issuer: appOrigin,
      audience: appOrigin,
      requiredClaims: ['exp', 'sub'],
    });
    const userId = Number(payload.sub);
    return Number.isSafeInteger(userId) && userId > 0 ? userId : undefined;
  }
}
