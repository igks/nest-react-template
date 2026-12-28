import { Injectable } from '@nestjs/common';
import { errors, jwtVerify, SignJWT } from 'jose';
import { AppConfig } from '../config/app-config.js';

const algorithm = 'HS256';
const type = 'at+jwt';

const mustChangePasswordClaim = 'must_change_password';

export interface AccessTokenLogin {
  userId: number;
  mustChangePassword: boolean;
}

@Injectable()
export class AccessTokens {
  constructor(private readonly config: AppConfig) {}

  issue(userId: number, mustChangePassword = false): Promise<string> {
    const { appOrigin, accessTokenKeys } = this.config;
    return new SignJWT(
      mustChangePassword ? { [mustChangePasswordClaim]: true } : {},
    )
      .setProtectedHeader({ alg: algorithm, typ: type })
      .setSubject(String(userId))
      .setIssuer(appOrigin)
      .setAudience(appOrigin)
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(accessTokenKeys[0]!);
  }

  async verify(token: string): Promise<AccessTokenLogin | undefined> {
    for (const key of this.config.accessTokenKeys) {
      try {
        return await this.loginFrom(token, key);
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

  private async loginFrom(
    token: string,
    key: Uint8Array,
  ): Promise<AccessTokenLogin | undefined> {
    const { appOrigin } = this.config;
    const { payload } = await jwtVerify(token, key, {
      algorithms: [algorithm],
      typ: type,
      issuer: appOrigin,
      audience: appOrigin,
      requiredClaims: ['exp', 'sub'],
    });
    const userId = Number(payload.sub);
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return undefined;
    }
    const mustChangePassword = payload[mustChangePasswordClaim] === true;
    return { userId, mustChangePassword };
  }
}
