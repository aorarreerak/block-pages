import { NextFunction, Request, Response } from 'express';
import { PageRole, UserRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { EffectivePageRole } from '../types/express';
import { AppError } from '../utils/appError';

export type PageAccessLevel = 'VIEWER' | 'EDITOR' | 'OWNER';

const ROLE_RANK: Record<EffectivePageRole, number> = {
  VIEWER: 1,
  EDITOR: 2,
  OWNER: 3,
  SUPER_ADMIN: 4,
};

const REQUIRED_RANK: Record<PageAccessLevel, number> = {
  VIEWER: 1,
  EDITOR: 2,
  OWNER: 3,
};

const uuidSchema = z.string().uuid('Invalid page ID format.');

export interface PagePermissionOptions {
  pageIdParam?: string;
}

export async function resolveEffectivePageRole(
  pageId: string,
  ownerId: string,
  userId: string,
  userSystemRole: UserRole
): Promise<EffectivePageRole | null> {
  if (userSystemRole === UserRole.SUPER_ADMIN) {
    return 'SUPER_ADMIN';
  }

  if (ownerId === userId) {
    return 'OWNER';
  }

  const permission = await prisma.pagePermission.findUnique({
    where: {
      pageId_userId: {
        pageId,
        userId,
      },
    },
    select: { role: true },
  });

  if (!permission) {
    return null;
  }

  return permission.role === PageRole.EDITOR ? 'EDITOR' : 'VIEWER';
}

export function requirePagePermission(
  minLevel: PageAccessLevel,
  options: PagePermissionOptions = {}
) {
  const paramName = options.pageIdParam ?? 'id';

  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
      }

      const rawPageId = req.params[paramName];
      const parsedId = uuidSchema.safeParse(rawPageId);
      if (!parsedId.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid page ID format.');
      }
      const pageId = parsedId.data;

      const page = await prisma.page.findUnique({
        where: { id: pageId },
      });

      if (!page) {
        throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found.');
      }

      const effectiveRole = await resolveEffectivePageRole(
        page.id,
        page.ownerId,
        req.user.id,
        req.user.role
      );

      if (!effectiveRole || ROLE_RANK[effectiveRole] < REQUIRED_RANK[minLevel]) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You do not have sufficient permission to access this page.'
        );
      }

      req.pageContext = { page, effectiveRole };
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
