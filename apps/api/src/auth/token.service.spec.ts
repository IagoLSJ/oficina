import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import { TokenService } from './token.service';

describe('TokenService', () => {
  const service = new TokenService(
    new ConfigService({
      JWT_ACCESS_SECRET: 'access-secret-which-is-long-enough-for-tests',
      JWT_REFRESH_SECRET: 'refresh-secret-which-is-long-enough-for-tests',
      JWT_ACCESS_TTL: '15m',
      JWT_REFRESH_TTL: '30d',
    }),
  );
  const user = { sub: 'user-id', tid: 'tenant-id', role: UserRole.OWNER, type: 'access' as const };

  it('creates a verifiable access token and a separate refresh token', () => {
    const pair = service.createPair(user);

    expect(service.verifyAccessToken(pair.accessToken)).toEqual(user);
    expect(service.verifyRefreshToken(pair.refreshToken)).toMatchObject({
      sub: user.sub,
      tid: user.tid,
      type: 'refresh',
    });
    expect(pair.accessToken).not.toBe(pair.refreshToken);
    expect(pair.refreshExpiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('rejects tampered tokens and wrong token purpose', () => {
    const pair = service.createPair(user);

    const [header, body, signature] = pair.accessToken.split('.');
    const changedSignature = `${signature?.[0] === 'A' ? 'B' : 'A'}${signature?.slice(1)}`;
    expect(() => service.verifyAccessToken(`${header}.${body}.${changedSignature}`)).toThrow();
    expect(() => service.verifyAccessToken(pair.refreshToken)).toThrow();
    expect(() => service.verifyRefreshToken(pair.accessToken)).toThrow();
  });

  it('stores refresh token hashes that do not reveal the original token', () => {
    const token = service.createPair(user).refreshToken;
    const digest = service.hash(token);

    expect(digest).not.toContain(token);
    expect(digest).toHaveLength(64);
  });
});
