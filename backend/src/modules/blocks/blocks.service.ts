import { Block, BlockType, Prisma, RevisionAction } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { resolveEffectivePageRole } from '../../middlewares/pagePermission.middleware';
import { SafeUser } from '../../types/express';
import { AppError } from '../../utils/appError';
import {
  computeInsertSortOrder,
  computeRestoreSortOrder,
  lockSiblingContainer,
  lockSiblingContainersSorted,
} from '../../utils/ordering';
import {
  CreateBlockInput,
  extractSearchText,
  MoveBlockInput,
  UpdateBlockInput,
  validateBlockDataByType,
} from './blocks.schema';

export const MAX_TOGGLE_DEPTH = 3;
export const RESTORE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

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

interface SubtreeRow {
  id: string;
  parent_id: string | null;
  type: string;
  deleted_at: Date | null;
  deleted_root_id: string | null;
  toggle_depth: number;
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

function buildRevisionSnapshot(
  block: Pick<Block, 'pageId' | 'parentId' | 'type' | 'data' | 'sortOrder' | 'deletedAt'>
) {
  return {
    pageId: block.pageId,
    parentId: block.parentId,
    type: block.type,
    data: block.data,
    sortOrder: block.sortOrder.toString(),
    deletedAt: block.deletedAt ? block.deletedAt.toISOString() : null,
  } as Prisma.InputJsonValue;
}

/**
 * Validates parentId (when non-null) and returns the number of TOGGLE ancestors
 * in the chain [parent, parent.parent, ...].
 */
async function getValidatedAncestorToggleDepth(
  tx: Prisma.TransactionClient,
  pageId: string,
  parentId: string | null,
  options?: { unavailableErrorCode?: 'PARENT_UNAVAILABLE' | 'INVALID_PARENT' }
): Promise<number> {
  if (parentId === null) {
    return 0;
  }

  const deletedCode = options?.unavailableErrorCode ?? 'INVALID_PARENT';
  const deletedStatus = deletedCode === 'PARENT_UNAVAILABLE' ? 409 : 400;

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
      if (deletedCode === 'PARENT_UNAVAILABLE') {
        throw new AppError(
          409,
          'PARENT_UNAVAILABLE',
          'Original parent toggle is no longer available.'
        );
      }
      if (currentId === parentId) {
        throw new AppError(404, 'PARENT_NOT_FOUND', 'Parent block not found.');
      }
      throw new AppError(400, 'INVALID_PARENT', 'Ancestor block in parent chain is missing.');
    }

    if (ancestor.deletedAt !== null) {
      throw new AppError(
        deletedStatus,
        deletedCode,
        deletedCode === 'PARENT_UNAVAILABLE'
          ? 'Original parent toggle is currently deleted. Restore the parent toggle first.'
          : 'Cannot attach block under a deleted parent.'
      );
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

  return ancestorToggleDepth;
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
  const ancestorToggleDepth = await getValidatedAncestorToggleDepth(tx, pageId, parentId);
  const blockToggleContribution = blockType === BlockType.TOGGLE ? 1 : 0;

  if (ancestorToggleDepth + blockToggleContribution > MAX_TOGGLE_DEPTH) {
    throw new AppError(
      400,
      'MAX_TOGGLE_DEPTH_EXCEEDED',
      `Toggle blocks can be nested at most ${MAX_TOGGLE_DEPTH} levels deep.`
    );
  }
}

async function fetchSubtreeAll(
  tx: Prisma.TransactionClient,
  rootBlockId: string
): Promise<SubtreeRow[]> {
  return tx.$queryRaw<SubtreeRow[]>`
    WITH RECURSIVE subtree AS (
      SELECT id, parent_id, type::text AS type, deleted_at, deleted_root_id,
             CASE WHEN type = 'TOGGLE' THEN 1 ELSE 0 END AS toggle_depth
      FROM blocks
      WHERE id = ${rootBlockId}::uuid
      UNION ALL
      SELECT b.id, b.parent_id, b.type::text AS type, b.deleted_at, b.deleted_root_id,
             s.toggle_depth + CASE WHEN b.type = 'TOGGLE' THEN 1 ELSE 0 END AS toggle_depth
      FROM blocks b
      INNER JOIN subtree s ON b.parent_id = s.id
    )
    SELECT id, parent_id, type, deleted_at, deleted_root_id, toggle_depth
    FROM subtree
  `;
}

async function fetchActiveSubtree(
  tx: Prisma.TransactionClient,
  rootBlockId: string
): Promise<SubtreeRow[]> {
  return tx.$queryRaw<SubtreeRow[]>`
    WITH RECURSIVE subtree AS (
      SELECT id, parent_id, type::text AS type, deleted_at, deleted_root_id,
             CASE WHEN type = 'TOGGLE' THEN 1 ELSE 0 END AS toggle_depth
      FROM blocks
      WHERE id = ${rootBlockId}::uuid AND deleted_at IS NULL
      UNION ALL
      SELECT b.id, b.parent_id, b.type::text AS type, b.deleted_at, b.deleted_root_id,
             s.toggle_depth + CASE WHEN b.type = 'TOGGLE' THEN 1 ELSE 0 END AS toggle_depth
      FROM blocks b
      INNER JOIN subtree s ON b.parent_id = s.id
      WHERE b.deleted_at IS NULL
    )
    SELECT id, parent_id, type, deleted_at, deleted_root_id, toggle_depth
    FROM subtree
  `;
}

async function fetchRestorableSubtree(
  tx: Prisma.TransactionClient,
  rootBlockId: string
): Promise<SubtreeRow[]> {
  return tx.$queryRaw<SubtreeRow[]>`
    WITH RECURSIVE subtree AS (
      SELECT id, parent_id, type::text AS type, deleted_at, deleted_root_id,
             CASE WHEN type = 'TOGGLE' THEN 1 ELSE 0 END AS toggle_depth
      FROM blocks
      WHERE id = ${rootBlockId}::uuid AND deleted_root_id = ${rootBlockId}::uuid
      UNION ALL
      SELECT b.id, b.parent_id, b.type::text AS type, b.deleted_at, b.deleted_root_id,
             s.toggle_depth + CASE WHEN b.type = 'TOGGLE' THEN 1 ELSE 0 END AS toggle_depth
      FROM blocks b
      INNER JOIN subtree s ON b.parent_id = s.id
      WHERE b.deleted_root_id = ${rootBlockId}::uuid
    )
    SELECT id, parent_id, type, deleted_at, deleted_root_id, toggle_depth
    FROM subtree
  `;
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

export async function moveBlock(
  blockId: string,
  actor: SafeUser,
  input: MoveBlockInput
): Promise<SerializedBlock> {
  if (input.afterBlockId === blockId || input.beforeBlockId === blockId) {
    throw new AppError(
      400,
      'INVALID_ANCHOR_BLOCK',
      'Cannot position a block relative to itself.'
    );
  }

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

  // 1. Check edit permission on Source Page
  const sourceRole = await resolveEffectivePageRole(
    existing.page.id,
    existing.page.ownerId,
    actor.id,
    actor.role
  );

  if (!sourceRole || sourceRole === 'VIEWER') {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to move blocks in this page.');
  }

  const targetPageId = input.targetPageId ?? existing.pageId;
  const isCrossPage = targetPageId !== existing.pageId;

  // 2. Check edit permission on Destination Page (if cross-page move)
  if (isCrossPage) {
    const targetPage = await prisma.page.findUnique({
      where: { id: targetPageId },
      select: { id: true, ownerId: true },
    });

    if (!targetPage) {
      throw new AppError(404, 'TARGET_PAGE_NOT_FOUND', 'Destination page not found.');
    }

    const targetRole = await resolveEffectivePageRole(
      targetPage.id,
      targetPage.ownerId,
      actor.id,
      actor.role
    );

    if (!targetRole || targetRole === 'VIEWER') {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You do not have permission to move blocks into the destination page.'
      );
    }
  }

  // If moving across pages and targetParentId is omitted, default to root (null).
  // If staying on same page and targetParentId is omitted, keep existing.parentId.
  const targetParentId =
    input.targetParentId !== undefined
      ? input.targetParentId
      : isCrossPage
        ? null
        : existing.parentId;

  return prisma.$transaction(async (tx) => {
    const current = await tx.block.findFirst({
      where: { id: blockId, deletedAt: null },
    });

    if (!current) {
      throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
    }

    // 3. Acquire advisory locks on source & destination sibling containers in deterministic sorted order
    await lockSiblingContainersSorted(tx, [
      { pageId: current.pageId, parentId: current.parentId },
      { pageId: targetPageId, parentId: targetParentId },
    ]);

    // 4. Fetch entire subtree (for cycle prevention, max toggle depth, and atomic cross-page update)
    const subtree = await fetchSubtreeAll(tx, blockId);
    const subtreeIdSet = new Set(subtree.map((row) => row.id));

    if (targetParentId !== null && subtreeIdSet.has(targetParentId)) {
      throw new AppError(
        400,
        'CIRCULAR_REFERENCE',
        'Cannot move a block into itself or one of its own descendants.'
      );
    }

    // 5. Validate destination parent & total toggle nesting depth after move
    const destinationAncestorToggleDepth = await getValidatedAncestorToggleDepth(
      tx,
      targetPageId,
      targetParentId
    );

    let activeSubtreeMaxToggleDepth = 0;
    for (const row of subtree) {
      if (row.deleted_at === null && Number(row.toggle_depth) > activeSubtreeMaxToggleDepth) {
        activeSubtreeMaxToggleDepth = Number(row.toggle_depth);
      }
    }

    if (destinationAncestorToggleDepth + activeSubtreeMaxToggleDepth > MAX_TOGGLE_DEPTH) {
      throw new AppError(
        400,
        'MAX_TOGGLE_DEPTH_EXCEEDED',
        `Moving this block would exceed the maximum toggle nesting depth of ${MAX_TOGGLE_DEPTH} levels.`
      );
    }

    // 6. Compute new fractional sortOrder (excluding the moving block itself)
    let newSortOrder: Prisma.Decimal;
    try {
      const orderResult = await computeInsertSortOrder(tx, {
        pageId: targetPageId,
        parentId: targetParentId,
        position: input.position,
        afterBlockId: input.afterBlockId,
        beforeBlockId: input.beforeBlockId,
        excludeBlockId: blockId,
      });
      newSortOrder = orderResult.sortOrder;
    } catch (err) {
      if (err instanceof Error && err.message === 'ANCHOR_NOT_FOUND') {
        throw new AppError(
          400,
          'INVALID_ANCHOR_BLOCK',
          'Anchor block must exist, not be deleted, and belong to the destination page and parent.'
        );
      }
      throw err;
    }

    // 7. Update moved root block (with optional optimistic locking)
    const whereClause: Prisma.BlockWhereInput = {
      id: blockId,
      deletedAt: null,
      ...(input.version !== undefined ? { version: input.version } : {}),
    };

    const updateResult = await tx.block.updateMany({
      where: whereClause,
      data: {
        pageId: targetPageId,
        parentId: targetParentId,
        sortOrder: newSortOrder,
        updatedById: actor.id,
        version: { increment: 1 },
      },
    });

    if (updateResult.count === 0) {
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

    // 8. If cross-page move, atomically update pageId for all descendants in the subtree
    if (isCrossPage) {
      const descendantIds = subtree.map((row) => row.id).filter((id) => id !== blockId);
      if (descendantIds.length > 0) {
        await tx.block.updateMany({
          where: { id: { in: descendantIds } },
          data: { pageId: targetPageId },
        });
      }
    }

    const updated = await tx.block.findUniqueOrThrow({
      where: { id: blockId },
    });

    await tx.blockRevision.create({
      data: {
        blockId: updated.id,
        version: updated.version,
        action: RevisionAction.MOVE,
        beforeData: buildRevisionSnapshot(current),
        afterData: buildRevisionSnapshot(updated),
        editedById: actor.id,
      },
    });

    return serializeBlock(updated);
  });
}

export async function softDeleteBlock(blockId: string, actor: SafeUser) {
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
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to delete this block.');
  }

  return prisma.$transaction(async (tx) => {
    const current = await tx.block.findFirst({
      where: { id: blockId, deletedAt: null },
    });

    if (!current) {
      throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
    }

    await lockSiblingContainer(tx, current.pageId, current.parentId);

    // Traverse ONLY active descendants so previously deleted children keep their own deletedRootId
    const activeSubtree = await fetchActiveSubtree(tx, blockId);
    const activeDescendantIds = activeSubtree
      .map((row) => row.id)
      .filter((id) => id !== blockId);

    const now = new Date();

    if (activeDescendantIds.length > 0) {
      await tx.block.updateMany({
        where: { id: { in: activeDescendantIds }, deletedAt: null },
        data: {
          deletedAt: now,
          deletedById: actor.id,
          deletedRootId: blockId,
        },
      });
    }

    const deletedRoot = await tx.block.update({
      where: { id: blockId },
      data: {
        deletedAt: now,
        deletedById: actor.id,
        deletedRootId: blockId,
        updatedById: actor.id,
        version: { increment: 1 },
      },
    });

    await tx.blockRevision.create({
      data: {
        blockId: deletedRoot.id,
        version: deletedRoot.version,
        action: RevisionAction.DELETE,
        beforeData: buildRevisionSnapshot(current),
        afterData: buildRevisionSnapshot(deletedRoot),
        editedById: actor.id,
      },
    });

    return {
      id: deletedRoot.id,
      deletedAt: deletedRoot.deletedAt,
      restorableUntil: new Date(now.getTime() + RESTORE_WINDOW_MS),
      deletedCount: activeSubtree.length,
    };
  });
}

export async function listTrashBlocks(pageId: string) {
  const cutoff = new Date(Date.now() - RESTORE_WINDOW_MS);

  const deletedBlocks = await prisma.block.findMany({
    where: {
      pageId,
      deletedAt: { not: null, gte: cutoff },
    },
    orderBy: { deletedAt: 'desc' },
  });

  const descendantCountByRoot = new Map<string, number>();
  for (const block of deletedBlocks) {
    if (block.deletedRootId && block.deletedRootId !== block.id) {
      descendantCountByRoot.set(
        block.deletedRootId,
        (descendantCountByRoot.get(block.deletedRootId) ?? 0) + 1
      );
    }
  }

  return deletedBlocks
    .filter((block) => block.deletedRootId === block.id)
    .map((block) => ({
      id: block.id,
      pageId: block.pageId,
      parentId: block.parentId,
      type: block.type,
      data: block.data,
      sortOrder: block.sortOrder.toString(),
      version: block.version,
      deletedAt: block.deletedAt,
      deletedById: block.deletedById,
      restorableUntil: new Date(block.deletedAt!.getTime() + RESTORE_WINDOW_MS),
      descendantCount: descendantCountByRoot.get(block.id) ?? 0,
    }));
}

export async function restoreBlock(blockId: string, actor: SafeUser) {
  const existing = await prisma.block.findUnique({
    where: { id: blockId },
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
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to restore this block.');
  }

  if (existing.deletedAt === null) {
    throw new AppError(400, 'BLOCK_NOT_DELETED', 'Block is not deleted.');
  }

  if (existing.deletedRootId !== existing.id) {
    throw new AppError(
      400,
      'NOT_DELETE_ROOT',
      'This block was deleted together with its parent block. Restore the parent block instead.'
    );
  }

  const elapsedMs = Date.now() - existing.deletedAt.getTime();
  if (elapsedMs > RESTORE_WINDOW_MS) {
    throw new AppError(
      410,
      'RESTORE_WINDOW_EXPIRED',
      'Restore window of 7 days has expired for this block.'
    );
  }

  return prisma.$transaction(async (tx) => {
    const current = await tx.block.findUnique({
      where: { id: blockId },
    });

    if (!current || current.deletedAt === null) {
      throw new AppError(400, 'BLOCK_NOT_DELETED', 'Block is already active or unavailable.');
    }

    // 1. Validate original parent is still active & valid
    const parentToggleDepth = await getValidatedAncestorToggleDepth(
      tx,
      current.pageId,
      current.parentId,
      { unavailableErrorCode: 'PARENT_UNAVAILABLE' }
    );

    // 2. Fetch ONLY descendants deleted in the same delete batch (matching deletedRootId)
    const restorableSubtree = await fetchRestorableSubtree(tx, blockId);
    let subtreeMaxToggleDepth = 0;
    for (const row of restorableSubtree) {
      if (Number(row.toggle_depth) > subtreeMaxToggleDepth) {
        subtreeMaxToggleDepth = Number(row.toggle_depth);
      }
    }

    if (parentToggleDepth + subtreeMaxToggleDepth > MAX_TOGGLE_DEPTH) {
      throw new AppError(
        400,
        'MAX_TOGGLE_DEPTH_EXCEEDED',
        `Restoring this block would exceed the maximum toggle nesting depth of ${MAX_TOGGLE_DEPTH} levels.`
      );
    }

    // 3. Lock target sibling container & resolve collision-safe sortOrder
    await lockSiblingContainer(tx, current.pageId, current.parentId);

    const { sortOrder: restoredSortOrder } = await computeRestoreSortOrder(tx, {
      pageId: current.pageId,
      parentId: current.parentId,
      originalSortOrder: current.sortOrder,
    });

    const descendantIds = restorableSubtree
      .map((row) => row.id)
      .filter((id) => id !== blockId);

    if (descendantIds.length > 0) {
      await tx.block.updateMany({
        where: { id: { in: descendantIds }, deletedRootId: blockId },
        data: {
          deletedAt: null,
          deletedById: null,
          deletedRootId: null,
        },
      });
    }

    const restoredRoot = await tx.block.update({
      where: { id: blockId },
      data: {
        deletedAt: null,
        deletedById: null,
        deletedRootId: null,
        sortOrder: restoredSortOrder,
        updatedById: actor.id,
        version: { increment: 1 },
      },
    });

    await tx.blockRevision.create({
      data: {
        blockId: restoredRoot.id,
        version: restoredRoot.version,
        action: RevisionAction.RESTORE,
        beforeData: buildRevisionSnapshot(current),
        afterData: buildRevisionSnapshot(restoredRoot),
        editedById: actor.id,
      },
    });

    return {
      ...serializeBlock(restoredRoot),
      restoredCount: restorableSubtree.length,
    };
  });
}
