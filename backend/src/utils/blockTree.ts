import { Block, BlockType, Prisma } from '@prisma/client';

export interface BlockTreeNode {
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
  children: BlockTreeNode[];
}

export interface PublicBlockTreeNode {
  id: string;
  parentId: string | null;
  type: BlockType;
  data: Prisma.JsonValue;
  sortOrder: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  children: PublicBlockTreeNode[];
}

/**
 * Builds an ordered nested block tree in O(N) from flat non-deleted blocks
 * already sorted by sortOrder ASC, createdAt ASC.
 * Blocks whose parentId is missing (e.g., parent was soft-deleted) are excluded
 * so deleted subtrees never leak into active page reads.
 */
export function buildBlockTree(blocks: Block[]): BlockTreeNode[] {
  const nodeMap = new Map<string, BlockTreeNode>();
  const roots: BlockTreeNode[] = [];

  for (const block of blocks) {
    if (block.deletedAt !== null) {
      continue;
    }
    nodeMap.set(block.id, {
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
      children: [],
    });
  }

  for (const node of nodeMap.values()) {
    if (node.parentId === null) {
      roots.push(node);
    } else {
      const parent = nodeMap.get(node.parentId);
      if (parent) {
        parent.children.push(node);
      }
    }
  }

  return roots;
}

export function toPublicBlockTree(nodes: BlockTreeNode[]): PublicBlockTreeNode[] {
  return nodes.map((node) => ({
    id: node.id,
    parentId: node.parentId,
    type: node.type,
    data: node.data,
    sortOrder: node.sortOrder,
    version: node.version,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    children: toPublicBlockTree(node.children),
  }));
}
