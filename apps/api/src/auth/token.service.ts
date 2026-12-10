import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AuthenticatedUser, TokenPayload } from './auth.types';

@Injectable()
export class TokenService {
  constructor(private readonly config: ConfigService) {}

  createPair(user: AuthenticatedUser): {
    accessToken: string;
    refreshToken: string;
    refreshExpiresAt: Date;
  } {
    const now = Math.floor(Date.now() / 1000);
    const accessExpiresAt = now + this.durationSeconds(this.config.get('JWT_ACCESS_TTL', '15m'));
    const refreshExpiresAt = now + this.durationSeconds(this.config.get('JWT_REFRESH_TTL', '30d'));
    return {
      accessToken: this.sign({ ...user, type: 'access', iat: now, exp: accessExpiresAt }),
      refreshToken: this.sign({ ...user, type: 'refresh', iat: now, exp: refreshExpiresAt }),
      refreshExpiresAt: new Date(refreshExpiresAt * 1000),
    };
  }

  verifyAccessToken(token: string): AuthenticatedUser {
    const payload = this.verify(token);
    if (payload.type !== 'access') throw new UnauthorizedException();
    return { sub: payload.sub, tid: payload.tid, role: payload.role, type: 'access' };
  }

  verifyRefreshToken(token: string): TokenPayload {
    const payload = this.verify(token);
    if (payload.type !== 'refresh') throw new UnauthorizedException();
    return payload;
  }

  hash(token: string): string {
    return createHmac('sha256', this.secret('refresh')).update(token).digest('hex');
  }

  private sign(payload: TokenPayload): string {
    const header = this.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const body = this.encode(JSON.stringify(payload));
    const input = `${header}.${body}`;
    return `${input}.${this.signature(input, payload.type)}`;
  }

  private verify(token: string): TokenPayload {
    const [header, body, signature, extra] = token.split('.');
    if (!header || !body || !signature || extra) throw new UnauthorizedException();
    const input = `${header}.${body}`;
    const parsedHeader = JSON.parse(Buffer.from(header, 'base64url').toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    if (parsedHeader.alg !== 'HS256' || parsedHeader.typ !== 'JWT')
      throw new UnauthorizedException();
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (payload.type !== 'access' && payload.type !== 'refresh') throw new UnauthorizedException();
    const expected = Buffer.from(this.signature(input, payload.type));
    const received = Buffer.from(signature);
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      throw new UnauthorizedException();
    }
    const roles = Object.values(UserRole) as string[];
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.tid !== 'string' ||
      !roles.includes(payload.role) ||
      !['access', 'refresh'].includes(payload.type) ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      throw new UnauthorizedException();
    }
    return payload;
  }

  private signature(input: string, type: TokenPayload['type']): string {
    return createHmac('sha256', this.secret(type)).update(input).digest('base64url');
  }

  private secret(type: TokenPayload['type']): string {
    const key = type === 'access' ? 'JWT_ACCESS_SECRET' : 'JWT_REFRESH_SECRET';
    const secret = this.config.get<string>(key);
    if (!secret || secret.length < 32)
      throw new Error(`${key} precisa ter ao menos 32 caracteres.`);
    return secret;
  }

  private encode(value: string): string {
    return Buffer.from(value).toString('base64url');
  }

  private durationSeconds(value: string): number {
    const match = /^([1-9]\d*)(s|m|h|d)$/.exec(value);
    if (!match) throw new Error('Duração de token inválida. Use s, m, h ou d.');
    const amount = Number(match[1]);
    const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[match[2] as 's' | 'm' | 'h' | 'd'];
    return amount * multiplier;
  }
}
