import { Block, BlockType, Prisma, RevisionAction } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { resolveEffectivePageRole } from '../../middlewares/pagePermission.middleware';
import { SafeUser } from '../../types/express';
import { AppError } from '../../utils/appError';
import { computeInsertSortOrder, lockSiblingContainer } from '../../utils/ordering';
import {
  CreateBlockInput,
  extractSearchText,
  UpdateBlockInput,
  validateBlockDataByType,
} from './blocks.schema';

export const MAX_TOGGLE_DEPTH = 3;

export interface SerializedBlock {
  id: string;
  pageId: string;
  parentId: string | null;
  type: BlockType;
  data: Prisma.JsonValue;
  sortOrder: string;
  version: number;
  createdById: string;
  updatedById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export function serializeBlock(block: Block): SerializedBlock {
  return {
    id: block.id,
    pageId: block.pageId,
    parentId: block.parentId,
    type: block.type,
    data: block.data,
    sortOrder: block.sortOrder.toString(),
    version: block.version,
    createdById: block.createdById,
    updatedById: block.updatedById,
    createdAt: block.createdAt,
    updatedAt: block.updatedAt,
  };
}

function buildRevisionSnapshot(block: Pick<Block, 'pageId' | 'parentId' | 'type' | 'data' | 'sortOrder'>) {
  return {
    pageId: block.pageId,
    parentId: block.parentId,
    type: block.type,
    data: block.data,
    sortOrder: block.sortOrder.toString(),
  } as Prisma.InputJsonValue;
}

/**
 * Validates that parentId (when provided) refers to an active TOGGLE block in the same page,
 * has no circular ancestor chain, and does not exceed MAX_TOGGLE_DEPTH (3 toggle levels).
 */
export async function validateParentAndDepth(
  tx: Prisma.TransactionClient,
  pageId: string,
  parentId: string | null,
  blockType: BlockType
): Promise<void> {
  if (parentId === null) {
    return;
  }

  const visited = new Set<string>();
  let currentId: string | null = parentId;
  let ancestorToggleDepth = 0;

  while (currentId !== null) {
    if (visited.has(currentId)) {
      throw new AppError(400, 'CIRCULAR_REFERENCE', 'Circular parent reference detected.');
    }
    visited.add(currentId);

    const ancestor: Pick<Block, 'id' | 'pageId' | 'parentId' | 'type' | 'deletedAt'> | null =
      await tx.block.findUnique({
        where: { id: currentId },
        select: { id: true, pageId: true, parentId: true, type: true, deletedAt: true },
      });

    if (!ancestor) {
      if (currentId === parentId) {
        throw new AppError(404, 'PARENT_NOT_FOUND', 'Parent block not found.');
      }
      throw new AppError(400, 'INVALID_PARENT', 'Ancestor block in parent chain is missing.');
    }

    if (ancestor.deletedAt !== null) {
      throw new AppError(400, 'INVALID_PARENT', 'Cannot attach block under a deleted parent.');
    }

    if (ancestor.pageId !== pageId) {
      throw new AppError(
        400,
        'CROSS_PAGE_PARENT',
        'Parent block must belong to the same page.'
      );
    }

    if (currentId === parentId && ancestor.type !== BlockType.TOGGLE) {
      throw new AppError(
        400,
        'PARENT_NOT_TOGGLE',
        'Only TOGGLE blocks can contain child blocks.'
      );
    }

    if (ancestor.type === BlockType.TOGGLE) {
      ancestorToggleDepth += 1;
    }

    currentId = ancestor.parentId;
  }

  if (blockType === BlockType.TOGGLE && ancestorToggleDepth + 1 > MAX_TOGGLE_DEPTH) {
    throw new AppError(
      400,
      'MAX_TOGGLE_DEPTH_EXCEEDED',
      `Toggle blocks can be nested at most ${MAX_TOGGLE_DEPTH} levels deep.`
    );
  }

  if (ancestorToggleDepth > MAX_TOGGLE_DEPTH) {
    throw new AppError(
      400,
      'MAX_TOGGLE_DEPTH_EXCEEDED',
      `Block exceeds maximum allowed nesting depth of ${MAX_TOGGLE_DEPTH} toggle levels.`
    );
  }
}

async function resolveImageAssetIfReferenced(
  tx: Prisma.TransactionClient,
  data: Record<string, unknown>
): Promise<Record<string, unknown>> {
  if (typeof data.assetId !== 'string') {
    return data;
  }

  const asset = await tx.uploadedAsset.findUnique({
    where: { id: data.assetId },
    select: { id: true, url: true },
  });

  if (!asset) {
    throw new AppError(400, 'INVALID_ASSET_REFERENCE', 'Referenced uploaded image asset not found.');
  }

  return {
    ...data,
    url: asset.url,
  };
}

export async function createBlock(
  pageId: string,
  actor: SafeUser,
  input: CreateBlockInput
): Promise<SerializedBlock> {
  const parentId = input.parentId ?? null;
  let validatedData = validateBlockDataByType(input.type, input.data);

  if (input.type === BlockType.POST) {
    validatedData = {
      ...validatedData,
      authorName: actor.username,
      createdAt: new Date().toISOString(),
    };
  }

  return prisma.$transaction(async (tx) => {
    await validateParentAndDepth(tx, pageId, parentId, input.type);

    if (input.type === BlockType.IMAGE) {
      validatedData = await resolveImageAssetIfReferenced(tx, validatedData);
    }

    await lockSiblingContainer(tx, pageId, parentId);

    let sortOrder: Prisma.Decimal;
    try {
      const orderResult = await computeInsertSortOrder(tx, {
        pageId,
        parentId,
        position: input.position,
        afterBlockId: input.afterBlockId,
        beforeBlockId: input.beforeBlockId,
      });
      sortOrder = orderResult.sortOrder;
    } catch (err) {
      if (err instanceof Error && err.message === 'ANCHOR_NOT_FOUND') {
        throw new AppError(
          400,
          'INVALID_ANCHOR_BLOCK',
          'Anchor block must exist, not be deleted, and belong to the same page and parent.'
        );
      }
      throw err;
    }

    const searchText = extractSearchText(input.type, validatedData);

    const created = await tx.block.create({
      data: {
        pageId,
        parentId,
        type: input.type,
        data: validatedData as Prisma.InputJsonValue,
        searchText,
        sortOrder,
        version: 1,
        createdById: actor.id,
      },
    });

    await tx.blockRevision.create({
      data: {
        blockId: created.id,
        version: created.version,
        action: RevisionAction.CREATE,
        beforeData: Prisma.JsonNull,
        afterData: buildRevisionSnapshot(created),
        editedById: actor.id,
      },
    });

    return serializeBlock(created);
  });
}

export async function getBlockById(blockId: string, actor: SafeUser): Promise<SerializedBlock> {
  const block = await prisma.block.findFirst({
    where: { id: blockId, deletedAt: null },
    include: {
      page: {
        select: { id: true, ownerId: true },
      },
    },
  });

  if (!block) {
    throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
  }

  const effectiveRole = await resolveEffectivePageRole(
    block.page.id,
    block.page.ownerId,
    actor.id,
    actor.role
  );

  if (!effectiveRole) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to view this block.');
  }

  return serializeBlock(block);
}

export async function updateBlock(
  blockId: string,
  actor: SafeUser,
  input: UpdateBlockInput
): Promise<SerializedBlock> {
  const existing = await prisma.block.findFirst({
    where: { id: blockId, deletedAt: null },
    include: {
      page: {
        select: { id: true, ownerId: true },
      },
    },
  });

  if (!existing) {
    throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
  }

  const effectiveRole = await resolveEffectivePageRole(
    existing.page.id,
    existing.page.ownerId,
    actor.id,
    actor.role
  );

  if (!effectiveRole || effectiveRole === 'VIEWER') {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to edit this block.');
  }

  let validatedData = validateBlockDataByType(existing.type, input.data);

  if (existing.type === BlockType.POST) {
    const prevData = (existing.data ?? {}) as Record<string, unknown>;
    validatedData = {
      ...validatedData,
      authorName: typeof prevData.authorName === 'string' ? prevData.authorName : actor.username,
      createdAt:
        typeof prevData.createdAt === 'string'
          ? prevData.createdAt
          : existing.createdAt.toISOString(),
    };
  }

  return prisma.$transaction(async (tx) => {
    const current = await tx.block.findFirst({
      where: { id: blockId, deletedAt: null },
    });

    if (!current) {
      throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
    }

    if (existing.type === BlockType.IMAGE) {
      validatedData = await resolveImageAssetIfReferenced(tx, validatedData);
    }

    const searchText = extractSearchText(current.type, validatedData);

    const whereClause: Prisma.BlockWhereInput = {
      id: blockId,
      deletedAt: null,
      ...(input.version !== undefined ? { version: input.version } : {}),
    };

    const result = await tx.block.updateMany({
      where: whereClause,
      data: {
        data: validatedData as Prisma.InputJsonValue,
        searchText,
        updatedById: actor.id,
        version: { increment: 1 },
      },
    });

    if (result.count === 0) {
      const latest = await tx.block.findFirst({
        where: { id: blockId, deletedAt: null },
        select: { version: true },
      });
      if (!latest) {
        throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
      }
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'Block was modified by another user. Please refresh and retry.',
        {
          expectedVersion: input.version,
          currentVersion: latest.version,
        }
      );
    }

    const updated = await tx.block.findUniqueOrThrow({
      where: { id: blockId },
    });

    await tx.blockRevision.create({
      data: {
        blockId: updated.id,
        version: updated.version,
        action: RevisionAction.UPDATE,
        beforeData: buildRevisionSnapshot(current),
        afterData: buildRevisionSnapshot(updated),
        editedById: actor.id,
      },
    });

    return serializeBlock(updated);
  });
}
