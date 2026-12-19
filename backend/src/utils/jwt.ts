import jwt, { SignOptions } from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { env } from '../config/env';

export interface JwtPayload {
  sub: string;
  role: UserRole;
  exp?: number;
}

export function signAccessToken(payload: JwtPayload, expiresIn?: SignOptions['expiresIn']): string {
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: (expiresIn ?? env.JWT_EXPIRES_IN) as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyAccessToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  if (typeof decoded !== 'object' || decoded === null || typeof decoded.sub !== 'string') {
    throw new Error('Invalid token payload');
  }
  return {
    sub: decoded.sub,
    role: decoded.role as UserRole,
    exp: typeof decoded.exp === 'number' ? decoded.exp : undefined,
  };
}
