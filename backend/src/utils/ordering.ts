import { Prisma } from '@prisma/client';

export const ORDER_STEP = new Prisma.Decimal(1024);
export const MIN_ORDER_GAP = new Prisma.Decimal('0.000000000001');

export interface SiblingOrder {
  id: string;
  sortOrder: Prisma.Decimal;
}

export interface ComputeOrderResult {
  sortOrder: Prisma.Decimal;
  rebalanced: boolean;
}

function makeContainerLockKey(pageId: string, parentId: string | null): string {
  return `block-order:${pageId}:${parentId ?? 'root'}`;
}

/**
 * Acquires a PostgreSQL transaction-scoped advisory lock for a specific (pageId, parentId)
 * sibling list so concurrent inserts/moves in the same container cannot collide on sortOrder.
 */
export async function lockSiblingContainer(
  tx: Prisma.TransactionClient,
  pageId: string,
  parentId: string | null
): Promise<void> {
  const lockKey = makeContainerLockKey(pageId, parentId);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
}

/**
 * Acquires advisory locks for one or more (pageId, parentId) containers in deterministic
 * lexicographical order to prevent deadlocks during cross-parent or cross-page moves.
 */
export async function lockSiblingContainersSorted(
  tx: Prisma.TransactionClient,
  containers: Array<{ pageId: string; parentId: string | null }>
): Promise<void> {
  const uniqueSortedKeys = Array.from(
    new Set(containers.map((c) => makeContainerLockKey(c.pageId, c.parentId)))
  ).sort();

  for (const key of uniqueSortedKeys) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
  }
}

/**
 * Acquires page-level tree structure advisory locks in deterministic sorted order.
 * Prevents concurrent structural mutations (e.g., mutual toggle moves creating a cycle,
 * or concurrent move + delete/restore on overlapping subtrees) without deadlocks.
 */
export async function lockPageTreesSorted(
  tx: Prisma.TransactionClient,
  pageIds: string[]
): Promise<void> {
  const uniqueSortedKeys = Array.from(new Set(pageIds.map((id) => `tree-structure:${id}`))).sort();

  for (const key of uniqueSortedKeys) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
  }
}

/**
 * Rebalances sortOrder values ONLY for active siblings under the given (pageId, parentId)
 * to spaced multiples of ORDER_STEP (1024, 2048, 3072, ...).
 */
export async function rebalanceSiblings(
  tx: Prisma.TransactionClient,
  pageId: string,
  parentId: string | null,
  excludeBlockId?: string
): Promise<SiblingOrder[]> {
  const siblings = await tx.block.findMany({
    where: {
      pageId,
      parentId,
      deletedAt: null,
      ...(excludeBlockId ? { id: { not: excludeBlockId } } : {}),
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: { id: true },
  });

  const updated: SiblingOrder[] = [];
  for (let i = 0; i < siblings.length; i++) {
    const nextOrder = ORDER_STEP.mul(i + 1);
    await tx.block.update({
      where: { id: siblings[i].id },
      data: { sortOrder: nextOrder },
    });
    updated.push({ id: siblings[i].id, sortOrder: nextOrder });
  }

  return updated;
}

/**
 * Computes a sparse/fractional sortOrder for inserting or moving a block at:
 * - top (first)
 * - bottom (last, default)
 * - after a specific sibling (afterBlockId)
 * - before a specific sibling (beforeBlockId)
 *
 * Updates zero existing rows in the normal case; triggers local sibling rebalance
 * ONLY if the gap between two adjacent siblings falls below MIN_ORDER_GAP.
 */
export async function computeInsertSortOrder(
  tx: Prisma.TransactionClient,
  params: {
    pageId: string;
    parentId: string | null;
    position?: 'top' | 'bottom';
    afterBlockId?: string | null;
    beforeBlockId?: string | null;
    excludeBlockId?: string;
  }
): Promise<ComputeOrderResult> {
  const {
    pageId,
    parentId,
    position = 'bottom',
    afterBlockId,
    beforeBlockId,
    excludeBlockId,
  } = params;

  // Fast path: top/bottom insert without an anchor only needs the single min/max sibling
  if (!afterBlockId && !beforeBlockId) {
    const edgeSibling = await tx.block.findFirst({
      where: {
        pageId,
        parentId,
        deletedAt: null,
        ...(excludeBlockId ? { id: { not: excludeBlockId } } : {}),
      },
      orderBy:
        position === 'top'
          ? [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
          : [{ sortOrder: 'desc' }, { createdAt: 'desc' }],
      select: { sortOrder: true },
    });

    if (!edgeSibling) {
      return { sortOrder: ORDER_STEP, rebalanced: false };
    }

    return {
      sortOrder:
        position === 'top'
          ? edgeSibling.sortOrder.minus(ORDER_STEP)
          : edgeSibling.sortOrder.plus(ORDER_STEP),
      rebalanced: false,
    };
  }

  let siblings = await tx.block.findMany({
    where: {
      pageId,
      parentId,
      deletedAt: null,
      ...(excludeBlockId ? { id: { not: excludeBlockId } } : {}),
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, sortOrder: true },
  });

  if (siblings.length === 0) {
    if (afterBlockId || beforeBlockId) {
      throw new Error('ANCHOR_NOT_FOUND');
    }
    return { sortOrder: ORDER_STEP, rebalanced: false };
  }

  if (afterBlockId) {
    const idx = siblings.findIndex((s) => s.id === afterBlockId);
    if (idx === -1) {
      throw new Error('ANCHOR_NOT_FOUND');
    }

    if (idx === siblings.length - 1) {
      return {
        sortOrder: siblings[idx].sortOrder.plus(ORDER_STEP),
        rebalanced: false,
      };
    }

    const prev = siblings[idx].sortOrder;
    const next = siblings[idx + 1].sortOrder;
    const gap = next.minus(prev);

    if (gap.lte(MIN_ORDER_GAP)) {
      siblings = await rebalanceSiblings(tx, pageId, parentId, excludeBlockId);
      const newPrev = siblings[idx].sortOrder;
      const newNext = siblings[idx + 1].sortOrder;
      return {
        sortOrder: newPrev.plus(newNext).div(2),
        rebalanced: true,
      };
    }

    return {
      sortOrder: prev.plus(next).div(2),
      rebalanced: false,
    };
  }

  if (beforeBlockId) {
    const idx = siblings.findIndex((s) => s.id === beforeBlockId);
    if (idx === -1) {
      throw new Error('ANCHOR_NOT_FOUND');
    }

    if (idx === 0) {
      return {
        sortOrder: siblings[0].sortOrder.minus(ORDER_STEP),
        rebalanced: false,
      };
    }

    const prev = siblings[idx - 1].sortOrder;
    const next = siblings[idx].sortOrder;
    const gap = next.minus(prev);

    if (gap.lte(MIN_ORDER_GAP)) {
      siblings = await rebalanceSiblings(tx, pageId, parentId, excludeBlockId);
      const newPrev = siblings[idx - 1].sortOrder;
      const newNext = siblings[idx].sortOrder;
      return {
        sortOrder: newPrev.plus(newNext).div(2),
        rebalanced: true,
      };
    }

    return {
      sortOrder: prev.plus(next).div(2),
      rebalanced: false,
    };
  }

  if (position === 'top') {
    return {
      sortOrder: siblings[0].sortOrder.minus(ORDER_STEP),
      rebalanced: false,
    };
  }

  return {
    sortOrder: siblings[siblings.length - 1].sortOrder.plus(ORDER_STEP),
    rebalanced: false,
  };
}

/**
 * Resolves the sortOrder when restoring a soft-deleted block to its original container:
 * - If no active sibling holds the exact original sortOrder, keeps original sortOrder untouched.
 * - If another block now occupies that exact sortOrder, places the restored block immediately
 *   after the colliding sibling (using midpoint or local rebalance if needed).
 */
export async function computeRestoreSortOrder(
  tx: Prisma.TransactionClient,
  params: {
    pageId: string;
    parentId: string | null;
    originalSortOrder: Prisma.Decimal;
  }
): Promise<ComputeOrderResult> {
  const { pageId, parentId, originalSortOrder } = params;

  const siblings = await tx.block.findMany({
    where: {
      pageId,
      parentId,
      deletedAt: null,
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, sortOrder: true },
  });

  const colliding = siblings.find((s) => s.sortOrder.equals(originalSortOrder));
  if (!colliding) {
    return { sortOrder: originalSortOrder, rebalanced: false };
  }

  return computeInsertSortOrder(tx, {
    pageId,
    parentId,
    afterBlockId: colliding.id,
  });
}
