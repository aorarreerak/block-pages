import { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/appError';

/**
 * Page-level access levels for Phase 3 (Page Management & Sharing).
 * Hierarchy: VIEWER < EDITOR < OWNER (SUPER_ADMIN bypasses page-level restrictions).
 */
export type PageAccessLevel = 'VIEWER' | 'EDITOR' | 'OWNER';

export interface PagePermissionOptions {
  /** Parameter name containing the page ID (default: 'id'). */
  pageIdParam?: string;
  /** Allow unauthenticated / non-member read access if the page is published. */
  allowPublicRead?: boolean;
}

/**
 * Placeholder middleware contract prepared for Phase 3 Page Permission enforcement.
 * Full page lookup and PagePermission evaluation will be implemented in Phase 3.
 */
export function requirePagePermission(
  _minLevel: PageAccessLevel,
  _options: PagePermissionOptions = {}
) {
  return (_req: Request, _res: Response, next: NextFunction) => {
    return next(
      new AppError(
        501,
        'NOT_IMPLEMENTED',
        'Page permission middleware will be enabled in Phase 3.'
      )
    );
  };
}
