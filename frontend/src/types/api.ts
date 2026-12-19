export type UserRole = 'SUPER_ADMIN' | 'GENERAL_USER';
export type PageRole = 'EDITOR' | 'VIEWER';
export type EffectivePageRole = 'SUPER_ADMIN' | 'OWNER' | 'EDITOR' | 'VIEWER';
export type BlockType = 'HEADING' | 'TEXT' | 'POST' | 'IMAGE' | 'CHECKLIST' | 'TOGGLE';
export type RevisionAction = 'CREATE' | 'UPDATE' | 'MOVE' | 'DELETE' | 'RESTORE';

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

export interface HeadingBlockData {
  level: 1 | 2 | 3;
  text: string;
}

export interface TextBlockData {
  text: string;
}

export interface PostBlockData {
  title: string;
  body: string;
  tags: string[];
  authorName?: string;
  createdAt?: string;
}

export interface ImageBlockData {
  assetId?: string;
  url: string;
  alt: string;
  caption: string;
}

export interface ChecklistItem {
  text: string;
  done: boolean;
}

export interface ChecklistBlockData {
  items: ChecklistItem[];
}

export interface ToggleBlockData {
  title: string;
  collapsed: boolean;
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

export interface TrashBlock {
  id: string;
  pageId: string;
  parentId: string | null;
  type: BlockType;
  data: Record<string, unknown>;
  sortOrder: string;
  version: number;
  deletedAt: string;
  deletedById: string | null;
  restorableUntil: string;
  descendantCount: number;
}

export interface BlockRevision {
  id: string;
  blockId: string;
  version: number;
  action: RevisionAction;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  editedBy: {
    id: string;
    username: string;
  };
  createdAt: string;
}

export interface UploadedImageAsset {
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface PageDetail extends PageSummary {
  blocks: BlockTreeNode[];
}

export interface PagePermissionItem {
  id: string;
  pageId: string;
  userId: string;
  role: PageRole;
  user: {
    id: string;
    username: string;
    email: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface PublicBlockTreeNode {
  id: string;
  parentId: string | null;
  type: BlockType;
  data: Record<string, unknown>;
  sortOrder: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  children: PublicBlockTreeNode[];
}

export interface PublicPageDetail {
  id: string;
  title: string;
  publicSlug: string;
  isPublished: boolean;
  owner: PageOwner | null;
  createdAt: string;
  updatedAt: string;
  blocks: PublicBlockTreeNode[];
}

export interface SearchResultItem {
  pageId: string;
  pageTitle: string;
  blockId: string;
  blockType: BlockType;
  preview: string;
  updatedAt: string;
}

export interface SearchMeta extends PaginationMeta {
  q: string;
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
