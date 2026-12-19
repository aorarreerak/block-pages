import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  BlockRevision,
  BlockTreeNode,
  BlockType,
  PageDetail,
  PagePermissionItem,
  PageRole,
  PageSummary,
  PaginationMeta,
  PublicPageDetail,
  SearchMeta,
  SearchResultItem,
  TrashBlock,
  UploadedImageAsset,
  User,
  UserRole,
} from '../types/api';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

const TOKEN_STORAGE_KEY = 'block_pages_jwt';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, string[] | unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, string[] | unknown>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  auth?: boolean;
}

async function apiRequest<T, M = undefined>(
  path: string,
  options: RequestOptions = {}
): Promise<ApiSuccessResponse<T, M>> {
  const { method = 'GET', body, auth = true } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to connect to the server. Please try again.');
  }

  let payload: ApiSuccessResponse<T, M> | ApiErrorResponse | null = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errBody = payload && !payload.success ? payload.error : null;
    const apiErr = new ApiError(
      response.status,
      errBody?.code ?? 'REQUEST_FAILED',
      errBody?.message ?? `Request failed with status ${response.status}`,
      errBody?.details
    );

    if (response.status === 401 && auth && unauthorizedHandler) {
      unauthorizedHandler();
    }

    throw apiErr;
  }

  if (!payload || !payload.success) {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Unexpected response format.');
  }

  return payload;
}

export const authApi = {
  register(input: { username: string; email: string; password: string }) {
    return apiRequest<User>('/auth/register', { method: 'POST', body: input, auth: false });
  },
  login(input: { email: string; password: string }) {
    return apiRequest<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: input,
      auth: false,
    });
  },
  me() {
    return apiRequest<User>('/auth/me');
  },
};

export const adminUsersApi = {
  list(params: {
    page?: number;
    limit?: number;
    search?: string;
    isActive?: 'true' | 'false' | '';
    role?: UserRole | '';
  }) {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.isActive) qs.set('isActive', params.isActive);
    if (params.role) qs.set('role', params.role);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<User[], PaginationMeta>(`/admin/users${suffix}`);
  },
  getById(id: string) {
    return apiRequest<User>(`/admin/users/${id}`);
  },
  setActive(id: string, isActive: boolean) {
    return apiRequest<User>(`/admin/users/${id}/activate`, {
      method: 'PATCH',
      body: { isActive },
    });
  },
  update(
    id: string,
    input: { username?: string; email?: string; role?: UserRole; isActive?: boolean }
  ) {
    return apiRequest<User>(`/admin/users/${id}`, {
      method: 'PATCH',
      body: input,
    });
  },
  remove(id: string) {
    return apiRequest<{ id: string; deletedAt: string }>(`/admin/users/${id}`, {
      method: 'DELETE',
    });
  },
};

export const pagesApi = {
  list(params: {
    page?: number;
    limit?: number;
    search?: string;
    scope?: 'all' | 'owned' | 'shared';
  }) {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.scope) qs.set('scope', params.scope);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PageSummary[], PaginationMeta>(`/pages${suffix}`);
  },
  create(title: string) {
    return apiRequest<PageSummary>('/pages', {
      method: 'POST',
      body: { title },
    });
  },
  getById(id: string) {
    return apiRequest<PageDetail>(`/pages/${id}`);
  },
  update(id: string, input: { title?: string; isPublished?: boolean }) {
    return apiRequest<PageSummary>(`/pages/${id}`, {
      method: 'PATCH',
      body: input,
    });
  },
  remove(id: string) {
    return apiRequest<{ id: string; deleted: boolean }>(`/pages/${id}`, {
      method: 'DELETE',
    });
  },
  listPermissions(pageId: string) {
    return apiRequest<PagePermissionItem[]>(`/pages/${pageId}/permissions`);
  },
  share(pageId: string, input: { email?: string; userId?: string; role: PageRole }) {
    return apiRequest<PagePermissionItem>(`/pages/${pageId}/permissions`, {
      method: 'POST',
      body: input,
    });
  },
  updatePermission(pageId: string, userId: string, role: PageRole) {
    return apiRequest<PagePermissionItem>(`/pages/${pageId}/permissions/${userId}`, {
      method: 'PATCH',
      body: { role },
    });
  },
  revokePermission(pageId: string, userId: string) {
    return apiRequest<{ pageId: string; userId: string; revoked: boolean }>(
      `/pages/${pageId}/permissions/${userId}`,
      { method: 'DELETE' }
    );
  },
  getPublicBySlug(slug: string) {
    return apiRequest<PublicPageDetail>(`/public/pages/${encodeURIComponent(slug)}`, {
      auth: false,
    });
  },
};

export const searchApi = {
  search(params: { q: string; page?: number; limit?: number; pageId?: string }) {
    const qs = new URLSearchParams();
    qs.set('q', params.q);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.pageId) qs.set('pageId', params.pageId);
    return apiRequest<SearchResultItem[], SearchMeta>(`/search?${qs.toString()}`);
  },
};

export const blocksApi = {
  create(
    pageId: string,
    input: {
      type: BlockType;
      data: Record<string, unknown>;
      parentId?: string | null;
      position?: 'top' | 'bottom';
      afterBlockId?: string | null;
      beforeBlockId?: string | null;
    }
  ) {
    return apiRequest<BlockTreeNode>(`/pages/${pageId}/blocks`, {
      method: 'POST',
      body: input,
    });
  },
  getById(id: string) {
    return apiRequest<BlockTreeNode>(`/blocks/${id}`);
  },
  update(id: string, input: { data: Record<string, unknown>; version: number }) {
    return apiRequest<BlockTreeNode>(`/blocks/${id}`, {
      method: 'PATCH',
      body: input,
    });
  },
  move(
    id: string,
    input: {
      targetPageId?: string;
      targetParentId?: string | null;
      position?: 'top' | 'bottom';
      afterBlockId?: string | null;
      beforeBlockId?: string | null;
      version: number;
    }
  ) {
    return apiRequest<BlockTreeNode>(`/blocks/${id}/move`, {
      method: 'POST',
      body: input,
    });
  },
  remove(id: string, version: number) {
    return apiRequest<{
      id: string;
      version: number;
      deletedAt: string;
      restorableUntil: string;
      deletedCount: number;
    }>(`/blocks/${id}`, {
      method: 'DELETE',
      body: { version },
    });
  },
  listTrash(pageId: string) {
    return apiRequest<TrashBlock[]>(`/pages/${pageId}/blocks/trash`);
  },
  restore(id: string, version: number) {
    return apiRequest<BlockTreeNode & { restoredCount: number }>(`/blocks/${id}/restore`, {
      method: 'POST',
      body: { version },
    });
  },
  listRevisions(id: string, params: { page?: number; limit?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<BlockRevision[], PaginationMeta>(`/blocks/${id}/revisions${suffix}`);
  },
};

export const uploadsApi = {
  async uploadImage(pageId: string, file: File): Promise<ApiSuccessResponse<UploadedImageAsset>> {
    const formData = new FormData();
    formData.append('pageId', pageId);
    formData.append('file', file);

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/uploads/images`, {
        method: 'POST',
        headers,
        body: formData,
      });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', 'Unable to connect to the server. Please try again.');
    }

    let payload: ApiSuccessResponse<UploadedImageAsset> | ApiErrorResponse | null = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const errBody = payload && !payload.success ? payload.error : null;
      const apiErr = new ApiError(
        response.status,
        errBody?.code ?? 'UPLOAD_ERROR',
        errBody?.message ?? `Upload failed with status ${response.status}`,
        errBody?.details
      );
      if (response.status === 401 && unauthorizedHandler) {
        unauthorizedHandler();
      }
      throw apiErr;
    }

    if (!payload || !payload.success) {
      throw new ApiError(response.status, 'INVALID_RESPONSE', 'Unexpected response format.');
    }

    return payload;
  },
};
