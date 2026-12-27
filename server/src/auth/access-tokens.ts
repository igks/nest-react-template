import { Injectable } from '@nestjs/common';
import { errors, type JWTPayload, jwtVerify, SignJWT } from 'jose';
import { AppConfig } from '../config/app-config.js';

const algorithm = 'HS256';
const type = 'at+jwt';

export interface Login {
  userId: number;
  sessionId: string;
}

@Injectable()
export class AccessTokens {
  constructor(private readonly config: AppConfig) {}

  issue({ userId, sessionId }: Login): Promise<string> {
    const { appOrigin, accessTokenKeys } = this.config;
    return new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: algorithm, typ: type })
      .setSubject(String(userId))
      .setIssuer(appOrigin)
      .setAudience(appOrigin)
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(accessTokenKeys[0]!);
  }

  async verify(token: string): Promise<Login | undefined> {
    for (const key of this.config.accessTokenKeys) {
      try {
        return loginFrom(await this.payloadOf(token, key));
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

  private async payloadOf(token: string, key: Uint8Array): Promise<JWTPayload> {
    const { appOrigin } = this.config;
    const { payload } = await jwtVerify(token, key, {
      algorithms: [algorithm],
      typ: type,
      issuer: appOrigin,
      audience: appOrigin,
      requiredClaims: ['exp', 'sub', 'sid'],
    });
    return payload;
  }
}

function loginFrom({ sub, sid }: JWTPayload): Login | undefined {
  const userId = Number(sub);
  return Number.isSafeInteger(userId) && typeof sid === 'string'
    ? { userId, sessionId: sid }
    : undefined;
}
