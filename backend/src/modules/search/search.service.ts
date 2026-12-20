import { BlockType, Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { resolveEffectivePageRole } from '../../middlewares/pagePermission.middleware';
import { SafeUser } from '../../types/express';
import { AppError } from '../../utils/appError';
import { SearchQuery } from './search.schema';

interface SearchRow {
  page_id: string;
  page_title: string;
  block_id: string;
  block_type: BlockType;
  search_text: string;
  updated_at: Date;
  total_count: bigint | number;
}

interface CountRow {
  total: bigint | number;
}

function escapeLikePattern(keyword: string): string {
  return keyword.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function buildContentPreview(text: string, keyword: string, maxLength = 160): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }

  const lowerText = normalized.toLowerCase();
  const lowerKey = keyword.toLowerCase();
  const matchIdx = lowerText.indexOf(lowerKey);

  if (matchIdx === -1) {
    return `${normalized.slice(0, maxLength - 3)}...`;
  }

  const contextBefore = Math.floor((maxLength - keyword.length) / 2);
  const start = Math.max(0, matchIdx - contextBefore);
  const end = Math.min(normalized.length, start + maxLength);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < normalized.length ? '...' : '';

  return `${prefix}${normalized.slice(start, end)}${suffix}`;
}

export async function searchBlocks(actor: SafeUser, query: SearchQuery) {
  const { q, page, limit, pageId } = query;

  // If caller filters by a specific pageId, explicitly enforce page permission to prevent IDOR
  if (pageId) {
    const targetPage = await prisma.page.findUnique({
      where: { id: pageId },
      select: { id: true, ownerId: true },
    });

    if (!targetPage) {
      throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found.');
    }

    const role = await resolveEffectivePageRole(
      targetPage.id,
      targetPage.ownerId,
      actor.id,
      actor.role
    );

    if (!role) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to search this page.');
    }
  }

  const escaped = escapeLikePattern(q);
  const pattern = `%${escaped}%`;
  const offset = (page - 1) * limit;
  const isSuperAdmin = actor.role === UserRole.SUPER_ADMIN;

  // Build parameterized page-access CTE (DB-level permission filtering)
  const pageFilterSql = pageId
    ? Prisma.sql`AND p.id = ${pageId}::uuid`
    : Prisma.empty;

  const accessiblePagesCte = isSuperAdmin
    ? Prisma.sql`
        SELECT p.id, p.title
        FROM pages p
        WHERE TRUE ${pageFilterSql}
      `
    : Prisma.sql`
        SELECT p.id, p.title
        FROM pages p
        WHERE (
          p.owner_id = ${actor.id}::uuid
          OR EXISTS (
            SELECT 1
            FROM page_permissions pp
            WHERE pp.page_id = p.id AND pp.user_id = ${actor.id}::uuid
          )
        )
        ${pageFilterSql}
      `;

  // Single recursive CTE query using COUNT(*) OVER() avoids scanning the tree twice
  const rows = await prisma.$queryRaw<SearchRow[]>`
    WITH RECURSIVE
    accessible_pages AS (${accessiblePagesCte}),
    active_blocks AS (
      SELECT b.id, b.page_id, ap.title AS page_title, b.type, b.search_text, b.updated_at
      FROM blocks b
      INNER JOIN accessible_pages ap ON ap.id = b.page_id
      WHERE b.parent_id IS NULL AND b.deleted_at IS NULL
      UNION ALL
      SELECT c.id, c.page_id, ab.page_title, c.type, c.search_text, c.updated_at
      FROM blocks c
      INNER JOIN active_blocks ab ON c.parent_id = ab.id
      WHERE c.deleted_at IS NULL
    )
    SELECT
      page_id,
      page_title,
      id AS block_id,
      type AS block_type,
      search_text,
      updated_at,
      COUNT(*) OVER()::bigint AS total_count
    FROM active_blocks
    WHERE search_text ILIKE ${pattern} ESCAPE '\\'
    ORDER BY updated_at DESC, block_id ASC
    LIMIT ${limit}
    OFFSET ${offset}
  `;

  let total = rows.length > 0 ? Number(rows[0].total_count) : 0;

  // Fallback count only when requesting an out-of-range page beyond total results
  if (rows.length === 0 && offset > 0) {
    const countRows = await prisma.$queryRaw<CountRow[]>`
      WITH RECURSIVE
      accessible_pages AS (${accessiblePagesCte}),
      active_blocks AS (
        SELECT b.id, b.page_id, b.search_text
        FROM blocks b
        INNER JOIN accessible_pages ap ON ap.id = b.page_id
        WHERE b.parent_id IS NULL AND b.deleted_at IS NULL
        UNION ALL
        SELECT c.id, c.page_id, c.search_text
        FROM blocks c
        INNER JOIN active_blocks ab ON c.parent_id = ab.id
        WHERE c.deleted_at IS NULL
      )
      SELECT COUNT(*)::bigint AS total
      FROM active_blocks
      WHERE search_text ILIKE ${pattern} ESCAPE '\\'
    `;
    total = Number(countRows[0]?.total ?? 0);
  }

  const items = rows.map((row) => ({
    pageId: row.page_id,
    pageTitle: row.page_title,
    blockId: row.block_id,
    blockType: row.block_type,
    preview: buildContentPreview(row.search_text, q),
    updatedAt: row.updated_at,
  }));

  return {
    items,
    meta: {
      q,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
