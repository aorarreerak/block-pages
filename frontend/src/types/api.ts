export type UserRole = 'SUPER_ADMIN' | 'GENERAL_USER';
export type PageRole = 'EDITOR' | 'VIEWER';
export type EffectivePageRole = 'SUPER_ADMIN' | 'OWNER' | 'EDITOR' | 'VIEWER';
export type BlockType = 'HEADING' | 'TEXT' | 'POST' | 'IMAGE' | 'CHECKLIST' | 'TOGGLE';

export interface User {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PageOwner {
  id: string;
  username: string;
}

export interface PageSummary {
  id: string;
  title: string;
  ownerId: string;
  owner: PageOwner | null;
  isPublished: boolean;
  publicSlug: string | null;
  myRole: EffectivePageRole;
  createdAt: string;
  updatedAt: string;
}

export interface BlockTreeNode {
  id: string;
  pageId: string;
  parentId: string | null;
  type: BlockType;
  data: Record<string, unknown>;
  sortOrder: string;
  version: number;
  createdById: string;
  updatedById: string | null;
  createdAt: string;
  updatedAt: string;
  children: BlockTreeNode[];
}

export interface PageDetail extends PageSummary {
  blocks: BlockTreeNode[];
}

export interface ApiSuccessResponse<T, M = undefined> {
  success: true;
  data: T;
  meta?: M;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, string[] | unknown>;
  };
}
