import crypto from 'crypto';
import { Page, PageRole, Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { sseHub } from '../realtime/sseHub';
import { EffectivePageRole, PageContext, SafeUser } from '../../types/express';
import { AppError } from '../../utils/appError';
import { buildBlockTree, toPublicBlockTree } from '../../utils/blockTree';
import {
  CreatePageInput,
  ListPagesQuery,
  SharePageInput,
  UpdatePageInput,
} from './pages.schema';

function generatePublicSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const suffix = crypto.randomBytes(4).toString('hex');
  return `${base || 'page'}-${suffix}`;
}

export async function createPage(owner: SafeUser, input: CreatePageInput) {
  const page = await prisma.page.create({
    data: {
      title: input.title,
      ownerId: owner.id,
      isPublished: false,
      publicSlug: null,
    },
    include: {
      owner: {
        select: { id: true, username: true },
      },
    },
  });

  const myRole: EffectivePageRole =
    owner.role === UserRole.SUPER_ADMIN ? 'SUPER_ADMIN' : 'OWNER';

  return {
    id: page.id,
    title: page.title,
    ownerId: page.ownerId,
    owner: page.owner,
    isPublished: page.isPublished,
    publicSlug: page.publicSlug,
    myRole,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  };
}

export async function listAccessiblePages(user: SafeUser, query: ListPagesQuery) {
  const { page, limit, search, scope } = query;
  const isSuperAdmin = user.role === UserRole.SUPER_ADMIN;

  let accessWhere: Prisma.PageWhereInput = {};

  if (scope === 'owned') {
    accessWhere = { ownerId: user.id };
  } else if (scope === 'shared') {
    accessWhere = { permissions: { some: { userId: user.id } } };
  } else if (!isSuperAdmin) {
    accessWhere = {
      OR: [{ ownerId: user.id }, { permissions: { some: { userId: user.id } } }],
    };
  }

  const where: Prisma.PageWhereInput = {
    ...accessWhere,
    ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
  };

  const [total, pages] = await Promise.all([
    prisma.page.count({ where }),
    prisma.page.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        owner: { select: { id: true, username: true } },
        permissions: {
          where: { userId: user.id },
          select: { role: true },
        },
      },
    }),
  ]);

  const items = pages.map((p) => {
    let myRole: EffectivePageRole = 'VIEWER';
    if (isSuperAdmin) {
      myRole = 'SUPER_ADMIN';
    } else if (p.ownerId === user.id) {
      myRole = 'OWNER';
    } else if (p.permissions[0]?.role === PageRole.EDITOR) {
      myRole = 'EDITOR';
    }

    return {
      id: p.id,
      title: p.title,
      ownerId: p.ownerId,
      owner: p.owner,
      isPublished: p.isPublished,
      publicSlug: p.publicSlug,
      myRole,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  });

  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getPageById(context: PageContext) {
  const { page, effectiveRole } = context;

  const [owner, blocks] = await Promise.all([
    prisma.user.findUnique({
      where: { id: page.ownerId },
      select: { id: true, username: true },
    }),
    prisma.block.findMany({
      where: {
        pageId: page.id,
        deletedAt: null,
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    }),
  ]);

  return {
    id: page.id,
    title: page.title,
    ownerId: page.ownerId,
    owner,
    isPublished: page.isPublished,
    publicSlug: page.publicSlug,
    myRole: effectiveRole,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
    blocks: buildBlockTree(blocks),
  };
}

export async function getPublicPageBySlug(slug: string) {
  const page = await prisma.page.findFirst({
    where: {
      publicSlug: slug,
      isPublished: true,
    },
    include: {
      owner: {
        select: { id: true, username: true },
      },
    },
  });

  if (!page) {
    throw new AppError(404, 'PUBLIC_PAGE_NOT_FOUND', 'Published page not found.');
  }

  const blocks = await prisma.block.findMany({
    where: {
      pageId: page.id,
      deletedAt: null,
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });

  return {
    id: page.id,
    title: page.title,
    publicSlug: page.publicSlug,
    isPublished: page.isPublished,
    owner: page.owner,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
    blocks: toPublicBlockTree(buildBlockTree(blocks)),
  };
}

export async function updatePage(context: PageContext, input: UpdatePageInput) {
  const { page, effectiveRole } = context;

  if (input.isPublished !== undefined && effectiveRole === 'EDITOR') {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Only the Page Owner or a Super Admin can publish or unpublish a page.'
    );
  }

  const nextTitle = input.title ?? page.title;
  const data: Prisma.PageUpdateInput = {};

  if (input.title !== undefined) {
    data.title = input.title;
  }

  if (input.isPublished !== undefined) {
    data.isPublished = input.isPublished;
    if (input.isPublished && !page.publicSlug) {
      data.publicSlug = generatePublicSlug(nextTitle);
    }
  }

  const updated = await prisma.page.update({
    where: { id: page.id },
    data,
    include: {
      owner: { select: { id: true, username: true } },
    },
  });

  sseHub.broadcastToPage(updated.id, 'page:updated', {
    pageId: updated.id,
    title: updated.title,
    isPublished: updated.isPublished,
    timestamp: new Date().toISOString(),
  });

  return {
    id: updated.id,
    title: updated.title,
    ownerId: updated.ownerId,
    owner: updated.owner,
    isPublished: updated.isPublished,
    publicSlug: updated.publicSlug,
    myRole: effectiveRole,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
}

export async function deletePage(pageId: string) {
  await prisma.page.delete({
    where: { id: pageId },
  });

  sseHub.disconnectPageAllClients(pageId, 'PAGE_DELETED');

  return { id: pageId, deleted: true };
}

export async function listPagePermissions(pageId: string) {
  const permissions = await prisma.pagePermission.findMany({
    where: { pageId },
    orderBy: { createdAt: 'asc' },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          email: true,
        },
      },
    },
  });

  return permissions.map((perm) => ({
    id: perm.id,
    pageId: perm.pageId,
    userId: perm.userId,
    role: perm.role,
    user: perm.user,
    createdAt: perm.createdAt,
    updatedAt: perm.updatedAt,
  }));
}

export async function sharePage(page: Page, actorId: string, input: SharePageInput) {
  const targetUser = await prisma.user.findFirst({
    where: input.userId ? { id: input.userId } : { email: input.email },
  });

  if (!targetUser || targetUser.deletedAt !== null) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Target user not found.');
  }

  if (!targetUser.isActive) {
    throw new AppError(
      400,
      'TARGET_USER_INACTIVE',
      'Cannot share a page with an inactive user.'
    );
  }

  if (targetUser.id === page.ownerId || targetUser.id === actorId) {
    throw new AppError(
      400,
      'CANNOT_SHARE_WITH_SELF_OR_OWNER',
      'Cannot share a page with yourself or the page owner.'
    );
  }

  try {
    const created = await prisma.pagePermission.create({
      data: {
        pageId: page.id,
        userId: targetUser.id,
        role: input.role,
      },
      include: {
        user: {
          select: { id: true, username: true, email: true },
        },
      },
    });

    return {
      id: created.id,
      pageId: created.pageId,
      userId: created.userId,
      role: created.role,
      user: created.user,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(
        409,
        'PERMISSION_ALREADY_EXISTS',
        'This user already has access to the page. Use PATCH to update their role.'
      );
    }
    throw err;
  }
}

export async function updatePagePermission(
  pageId: string,
  targetUserId: string,
  role: PageRole
) {
  const existing = await prisma.pagePermission.findUnique({
    where: {
      pageId_userId: { pageId, userId: targetUserId },
    },
  });

  if (!existing) {
    throw new AppError(
      404,
      'PERMISSION_NOT_FOUND',
      'Sharing permission for this user was not found.'
    );
  }

  const updated = await prisma.pagePermission.update({
    where: { id: existing.id },
    data: { role },
    include: {
      user: {
        select: { id: true, username: true, email: true },
      },
    },
  });

  return {
    id: updated.id,
    pageId: updated.pageId,
    userId: updated.userId,
    role: updated.role,
    user: updated.user,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
}

export async function revokePagePermission(pageId: string, targetUserId: string) {
  const existing = await prisma.pagePermission.findUnique({
    where: {
      pageId_userId: { pageId, userId: targetUserId },
    },
  });

  if (!existing) {
    throw new AppError(
      404,
      'PERMISSION_NOT_FOUND',
      'Sharing permission for this user was not found.'
    );
  }

  await prisma.pagePermission.delete({
    where: { id: existing.id },
  });

  sseHub.disconnectUserFromPage(pageId, targetUserId, 'PERMISSION_REVOKED');

  return { pageId, userId: targetUserId, revoked: true };
}
