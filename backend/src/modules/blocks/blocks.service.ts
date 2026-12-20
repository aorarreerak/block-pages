import { Block, BlockType, Prisma, RevisionAction, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { resolveEffectivePageRole } from '../../middlewares/pagePermission.middleware';
import { isSignedProxyUrlForAsset } from '../uploads/imageAccess';
import { sseHub } from '../realtime/sseHub';
import { SafeUser } from '../../types/express';
import { AppError } from '../../utils/appError';
import {
  computeInsertSortOrder,
  computeRestoreSortOrder,
  lockPageTreesSorted,
  lockSiblingContainer,
  lockSiblingContainersSorted,
} from '../../utils/ordering';
import {
  CreateBlockInput,
  extractSearchText,
  ListRevisionsQuery,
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

/**
 * Enforces upload-only image policy:
 * - Image block MUST reference a genuine UploadedAsset record stored in uploaded_assets.
 * - Arbitrary external URLs are rejected (400 IMAGE_NOT_UPLOADED).
 * - Actor must be the uploader, a SUPER_ADMIN, or updating an existing block that already
 *   references the same asset (so Editors can edit alt/caption on an Owner's image block).
 */
async function resolveVerifiedImageAsset(
  tx: Prisma.TransactionClient,
  data: Record<string, unknown>,
  actor: SafeUser,
  existingBlock?: Block
): Promise<Record<string, unknown>> {
  const assetId = typeof data.assetId === 'string' ? data.assetId : undefined;
  const url = typeof data.url === 'string' ? data.url : undefined;

  const asset = assetId
    ? await tx.uploadedAsset.findUnique({ where: { id: assetId } })
    : url
      ? await tx.uploadedAsset.findUnique({ where: { url } })
      : null;

  if (!asset) {
    throw new AppError(
      400,
      'IMAGE_NOT_UPLOADED',
      'Image must be uploaded through the system (/api/uploads/images). External URLs are not allowed.'
    );
  }

  if (url && asset.url !== url && !isSignedProxyUrlForAsset(url, asset.id)) {
    throw new AppError(
      400,
      'INVALID_ASSET_REFERENCE',
      'Provided image url does not match the referenced uploaded asset.'
    );
  }

  const isExistingSameAsset = (() => {
    if (!existingBlock || existingBlock.type !== BlockType.IMAGE) return false;
    const prev = (existingBlock.data ?? {}) as Record<string, unknown>;
    return prev.assetId === asset.id || prev.url === asset.url;
  })();

  if (
    asset.uploadedById !== actor.id &&
    actor.role !== UserRole.SUPER_ADMIN &&
    !isExistingSameAsset
  ) {
    throw new AppError(
      403,
      'UNAUTHORIZED_ASSET_REFERENCE',
      'You are not authorized to reference an image asset uploaded by another user.'
    );
  }

  return {
    assetId: asset.id,
    url: asset.url,
    alt: typeof data.alt === 'string' ? data.alt : '',
    caption: typeof data.caption === 'string' ? data.caption : '',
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

  const result = await prisma.$transaction(async (tx) => {
    await validateParentAndDepth(tx, pageId, parentId, input.type);

    if (input.type === BlockType.IMAGE) {
      validatedData = await resolveVerifiedImageAsset(tx, validatedData, actor);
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

  sseHub.broadcastToPage(pageId, 'block:created', {
    pageId,
    blockId: result.id,
    type: result.type,
    parentId: result.parentId,
    version: result.version,
    actorId: actor.id,
    actorUsername: actor.username,
    timestamp: new Date().toISOString(),
  });

  return result;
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

  const updatedBlock = await prisma.$transaction(async (tx) => {
    const current = await tx.block.findFirst({
      where: { id: blockId, deletedAt: null },
    });

    if (!current) {
      throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
    }

    if (current.type === BlockType.IMAGE) {
      validatedData = await resolveVerifiedImageAsset(tx, validatedData, actor, current);
    }

    const searchText = extractSearchText(current.type, validatedData);

    const result = await tx.block.updateMany({
      where: {
        id: blockId,
        version: input.version,
        deletedAt: null,
      },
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

  sseHub.broadcastToPage(updatedBlock.pageId, 'block:updated', {
    pageId: updatedBlock.pageId,
    blockId: updatedBlock.id,
    version: updatedBlock.version,
    actorId: actor.id,
    actorUsername: actor.username,
    timestamp: new Date().toISOString(),
  });

  return updatedBlock;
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

  const moveResult = await prisma.$transaction(async (tx) => {
    // 1. Acquire deterministic page-level tree structure lock(s) to prevent concurrent cycles & subtree races
    await lockPageTreesSorted(tx, [existing.pageId, targetPageId]);

    const current = await tx.block.findFirst({
      where: { id: blockId, deletedAt: null },
    });

    if (!current) {
      throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
    }

    // Re-evaluate targetParentId against latest committed current state
    const targetParentId =
      input.targetParentId !== undefined
        ? input.targetParentId
        : targetPageId !== current.pageId
          ? null
          : current.parentId;

    // 2. Acquire deterministic sibling container locks for ordering consistency
    await lockSiblingContainersSorted(tx, [
      { pageId: current.pageId, parentId: current.parentId },
      { pageId: targetPageId, parentId: targetParentId },
    ]);

    // 3. Cycle prevention & subtree depth check under tree lock
    const subtree = await fetchSubtreeAll(tx, blockId);
    const subtreeIdSet = new Set(subtree.map((row) => row.id));

    if (targetParentId !== null && subtreeIdSet.has(targetParentId)) {
      throw new AppError(
        400,
        'CIRCULAR_REFERENCE',
        'Cannot move a block into itself or one of its own descendants.'
      );
    }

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

    // 4. Compute fractional sortOrder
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

    // 5. Atomic optimistic lock check & update
    const updateResult = await tx.block.updateMany({
      where: {
        id: blockId,
        version: input.version,
        deletedAt: null,
      },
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

    if (targetPageId !== current.pageId) {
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

    return {
      sourcePageId: current.pageId,
      block: serializeBlock(updated),
    };
  });

  const nowIso = new Date().toISOString();
  if (moveResult.sourcePageId === moveResult.block.pageId) {
    sseHub.broadcastToPage(moveResult.block.pageId, 'block:moved', {
      pageId: moveResult.block.pageId,
      blockId: moveResult.block.id,
      parentId: moveResult.block.parentId,
      version: moveResult.block.version,
      actorId: actor.id,
      actorUsername: actor.username,
      timestamp: nowIso,
    });
  } else {
    // Isolated cross-page notifications: never leak destination info to source or source info to destination
    sseHub.broadcastToPage(moveResult.sourcePageId, 'block:moved_out', {
      pageId: moveResult.sourcePageId,
      blockId: moveResult.block.id,
      actorId: actor.id,
      actorUsername: actor.username,
      timestamp: nowIso,
    });
    sseHub.broadcastToPage(moveResult.block.pageId, 'block:moved_in', {
      pageId: moveResult.block.pageId,
      blockId: moveResult.block.id,
      parentId: moveResult.block.parentId,
      version: moveResult.block.version,
      actorId: actor.id,
      actorUsername: actor.username,
      timestamp: nowIso,
    });
  }

  return moveResult.block;
}

export async function softDeleteBlock(blockId: string, actor: SafeUser, expectedVersion: number) {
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

  const deleteResult = await prisma.$transaction(async (tx) => {
    await lockPageTreesSorted(tx, [existing.pageId]);

    const current = await tx.block.findFirst({
      where: { id: blockId, deletedAt: null },
    });

    if (!current) {
      throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
    }

    await lockSiblingContainer(tx, current.pageId, current.parentId);

    const activeSubtree = await fetchActiveSubtree(tx, blockId);
    const activeDescendantIds = activeSubtree
      .map((row) => row.id)
      .filter((id) => id !== blockId);

    const now = new Date();

    // Atomic optimistic lock on root block FIRST so descendants are untouched on conflict
    const rootUpdate = await tx.block.updateMany({
      where: {
        id: blockId,
        version: expectedVersion,
        deletedAt: null,
      },
      data: {
        deletedAt: now,
        deletedById: actor.id,
        deletedRootId: blockId,
        updatedById: actor.id,
        version: { increment: 1 },
      },
    });

    if (rootUpdate.count === 0) {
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
          expectedVersion,
          currentVersion: latest.version,
        }
      );
    }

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

    const deletedRoot = await tx.block.findUniqueOrThrow({
      where: { id: blockId },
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
      version: deletedRoot.version,
      deletedAt: deletedRoot.deletedAt,
      restorableUntil: new Date(now.getTime() + RESTORE_WINDOW_MS),
      deletedCount: activeSubtree.length,
    };
  });

  sseHub.broadcastToPage(existing.pageId, 'block:deleted', {
    pageId: existing.pageId,
    blockId: deleteResult.id,
    version: deleteResult.version,
    deletedCount: deleteResult.deletedCount,
    actorId: actor.id,
    actorUsername: actor.username,
    timestamp: new Date().toISOString(),
  });

  return deleteResult;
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

export async function restoreBlock(blockId: string, actor: SafeUser, expectedVersion: number) {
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

  const restoreResult = await prisma.$transaction(async (tx) => {
    await lockPageTreesSorted(tx, [existing.pageId]);

    const current = await tx.block.findUnique({
      where: { id: blockId },
    });

    if (!current || current.deletedAt === null) {
      throw new AppError(400, 'BLOCK_NOT_DELETED', 'Block is already active or unavailable.');
    }

    const parentToggleDepth = await getValidatedAncestorToggleDepth(
      tx,
      current.pageId,
      current.parentId,
      { unavailableErrorCode: 'PARENT_UNAVAILABLE' }
    );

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

    await lockSiblingContainer(tx, current.pageId, current.parentId);

    const { sortOrder: restoredSortOrder } = await computeRestoreSortOrder(tx, {
      pageId: current.pageId,
      parentId: current.parentId,
      originalSortOrder: current.sortOrder,
    });

    // Atomic optimistic lock on root block FIRST
    const rootRestore = await tx.block.updateMany({
      where: {
        id: blockId,
        version: expectedVersion,
        deletedAt: { not: null },
      },
      data: {
        deletedAt: null,
        deletedById: null,
        deletedRootId: null,
        sortOrder: restoredSortOrder,
        updatedById: actor.id,
        version: { increment: 1 },
      },
    });

    if (rootRestore.count === 0) {
      const latest = await tx.block.findUnique({
        where: { id: blockId },
        select: { version: true, deletedAt: true },
      });
      if (!latest) {
        throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
      }
      if (latest.deletedAt === null) {
        throw new AppError(400, 'BLOCK_NOT_DELETED', 'Block was already restored.');
      }
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'Block was modified by another user. Please refresh and retry.',
        {
          expectedVersion,
          currentVersion: latest.version,
        }
      );
    }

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

    const restoredRoot = await tx.block.findUniqueOrThrow({
      where: { id: blockId },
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

  sseHub.broadcastToPage(restoreResult.pageId, 'block:restored', {
    pageId: restoreResult.pageId,
    blockId: restoreResult.id,
    parentId: restoreResult.parentId,
    version: restoreResult.version,
    restoredCount: restoreResult.restoredCount,
    actorId: actor.id,
    actorUsername: actor.username,
    timestamp: new Date().toISOString(),
  });

  return restoreResult;
}

function extractSnapshotPageId(snapshot: Prisma.JsonValue | null): string | null {
  if (snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)) {
    const val = (snapshot as Record<string, unknown>).pageId;
    return typeof val === 'string' ? val : null;
  }
  return null;
}

export async function listBlockRevisions(
  blockId: string,
  actor: SafeUser,
  query: ListRevisionsQuery
) {
  // Include soft-deleted blocks so authorized users can inspect revision history of deleted blocks
  const block = await prisma.block.findUnique({
    where: { id: blockId },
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
    throw new AppError(
      403,
      'FORBIDDEN',
      'You do not have permission to view revision history for this block.'
    );
  }

  const allRevisions = await prisma.blockRevision.findMany({
    where: { blockId },
    orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
    include: {
      editedBy: {
        select: { id: true, username: true },
      },
    },
  });

  // Determine authorization for any historical pages referenced by cross-page moves
  const pageAccessCache = new Map<string, boolean>();
  pageAccessCache.set(block.pageId, true);

  const referencedPageIds = new Set<string>();
  for (const rev of allRevisions) {
    const beforePageId = extractSnapshotPageId(rev.beforeData);
    const afterPageId = extractSnapshotPageId(rev.afterData);
    if (beforePageId && beforePageId !== block.pageId) referencedPageIds.add(beforePageId);
    if (afterPageId && afterPageId !== block.pageId) referencedPageIds.add(afterPageId);
  }

  if (actor.role === UserRole.SUPER_ADMIN) {
    for (const pid of referencedPageIds) {
      pageAccessCache.set(pid, true);
    }
  } else if (referencedPageIds.size > 0) {
    const pages = await prisma.page.findMany({
      where: { id: { in: Array.from(referencedPageIds) } },
      select: {
        id: true,
        ownerId: true,
        permissions: {
          where: { userId: actor.id },
          select: { role: true },
        },
      },
    });

    for (const p of pages) {
      const hasAccess = p.ownerId === actor.id || p.permissions.length > 0;
      pageAccessCache.set(p.id, hasAccess);
    }
    for (const pid of referencedPageIds) {
      if (!pageAccessCache.has(pid)) {
        pageAccessCache.set(pid, false);
      }
    }
  }

  // Filter & redact cross-page revisions to prevent information leakage from unauthorized source pages
  const visibleRevisions = [];
  for (const rev of allRevisions) {
    const beforePageId = extractSnapshotPageId(rev.beforeData);
    const afterPageId = extractSnapshotPageId(rev.afterData);

    const canSeeAfter = afterPageId ? Boolean(pageAccessCache.get(afterPageId)) : true;
    if (!canSeeAfter) {
      // Revision occurred wholly inside an unauthorized source page -> exclude
      continue;
    }

    const canSeeBefore = beforePageId ? Boolean(pageAccessCache.get(beforePageId)) : true;
    const sanitizedBefore = canSeeBefore
      ? rev.beforeData
      : { redacted: true, reason: 'SOURCE_PAGE_UNAUTHORIZED' };

    visibleRevisions.push({
      id: rev.id,
      blockId: rev.blockId,
      version: rev.version,
      action: rev.action,
      beforeData: sanitizedBefore,
      afterData: rev.afterData,
      editedBy: rev.editedBy,
      createdAt: rev.createdAt,
    });
  }

  const total = visibleRevisions.length;
  const start = (query.page - 1) * query.limit;
  const items = visibleRevisions.slice(start, start + query.limit);

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}
