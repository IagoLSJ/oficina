import { UserRole } from '@prisma/client';

export interface AuthenticatedUser {
  sub: string;
  tid: string;
  role: UserRole;
  type: 'access';
}

export interface TokenPayload extends Omit<AuthenticatedUser, 'type'> {
  type: 'access' | 'refresh';
  iat: number;
  exp: number;
}
