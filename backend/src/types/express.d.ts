import { Page, UserRole } from '@prisma/client';

export interface SafeUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type EffectivePageRole = 'SUPER_ADMIN' | 'OWNER' | 'EDITOR' | 'VIEWER';

export interface PageContext {
  page: Page;
  effectiveRole: EffectivePageRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: SafeUser;
      tokenExpMs?: number;
      pageContext?: PageContext;
    }
  }
}
