import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/appError';
import { verifyAccessToken } from '../utils/jwt';
import { toSafeUser } from '../utils/userSerializer';

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

async function resolveUserFromToken(token: string) {
  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired authentication token.');
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
  });

  if (!user || user.deletedAt !== null) {
    throw new AppError(401, 'ACCOUNT_UNAVAILABLE', 'Account no longer exists or has been removed.');
  }

  if (!user.isActive) {
    throw new AppError(
      403,
      'ACCOUNT_INACTIVE',
      'Account is inactive. Please contact a Super Admin.'
    );
  }

  return {
    user: toSafeUser(user),
    tokenExpMs: payload.exp ? payload.exp * 1000 : undefined,
  };
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required.');
    }

    const resolved = await resolveUserFromToken(token);
    req.user = resolved.user;
    req.tokenExpMs = resolved.tokenExpMs;
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next();
    }

    const resolved = await resolveUserFromToken(token);
    req.user = resolved.user;
    req.tokenExpMs = resolved.tokenExpMs;
    return next();
  } catch (err) {
    return next(err);
  }
}
