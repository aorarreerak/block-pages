import { BlockType } from '@prisma/client';
import { z } from 'zod';

export const pageIdBlocksParamSchema = z.object({
  pageId: z.string().uuid('Invalid page ID format.'),
});

export const blockIdParamSchema = z.object({
  id: z.string().uuid('Invalid block ID format.'),
});

// 1. Heading: level 1-3, text max 200 chars
export const headingDataSchema = z
  .object({
    level: z.number().int().min(1, 'Heading level must be between 1 and 3.').max(3, 'Heading level must be between 1 and 3.'),
    text: z.string().trim().min(1, 'Heading text is required.').max(200, 'Heading text must be at most 200 characters.'),
  })
  .strip();

// 2. Text: text max 10,000 chars
export const textDataSchema = z
  .object({
    text: z.string().max(10000, 'Text content must be at most 10,000 characters.'),
  })
  .strip();

// 3. Post: title required, body, tags max 5 (authorName & createdAt set by server)
export const postDataSchema = z
  .object({
    title: z.string().trim().min(1, 'Post title is required.').max(255, 'Post title must be at most 255 characters.'),
    body: z.string().max(50000, 'Post body is too long.').default(''),
    tags: z
      .array(z.string().trim().min(1, 'Tag cannot be empty.').max(50, 'Tag must be at most 50 characters.'))
      .max(5, 'Post can have at most 5 tags.')
      .default([]),
  })
  .strip();

// 4. Image: must reference an uploaded asset (by assetId or uploaded url), alt, caption
export const imageDataSchema = z
  .object({
    url: z.string().trim().url('Image url must be a valid URL.').max(1024).optional(),
    alt: z.string().trim().max(255).default(''),
    caption: z.string().trim().max(500).default(''),
    assetId: z.string().uuid('Invalid asset ID format.').optional(),
  })
  .strip()
  .refine((data) => Boolean(data.assetId || data.url), {
    message: 'Image block requires either assetId or an uploaded image url.',
  });

// 5. Checklist: items [{ text, done }] max 50 items
export const checklistItemSchema = z
  .object({
    text: z.string().trim().min(1, 'Checklist item text is required.').max(500),
    done: z.boolean(),
  })
  .strip();

export const checklistDataSchema = z
  .object({
    items: z
      .array(checklistItemSchema)
      .max(50, 'Checklist can have at most 50 items.'),
  })
  .strip();

// 6. Toggle: title, collapsed
export const toggleDataSchema = z
  .object({
    title: z.string().trim().min(1, 'Toggle title is required.').max(200, 'Toggle title must be at most 200 characters.'),
    collapsed: z.boolean().default(false),
  })
  .strip();

export const createBlockBodySchema = z
  .object({
    type: z.nativeEnum(BlockType),
    data: z.record(z.unknown()),
    parentId: z.string().uuid('Invalid parent block ID format.').nullable().optional(),
    position: z.enum(['top', 'bottom']).optional(),
    afterBlockId: z.string().uuid('Invalid afterBlockId format.').nullable().optional(),
    beforeBlockId: z.string().uuid('Invalid beforeBlockId format.').nullable().optional(),
  })
  .strip()
  .refine((body) => !(body.afterBlockId && body.beforeBlockId), {
    message: 'Specify either afterBlockId or beforeBlockId, not both.',
  });

export const updateBlockBodySchema = z
  .object({
    data: z.record(z.unknown()),
    version: z.number().int().min(1, 'version must be a positive integer.'),
  })
  .strip();

export const moveBlockBodySchema = z
  .object({
    targetPageId: z.string().uuid('Invalid targetPageId format.').optional(),
    targetParentId: z.string().uuid('Invalid targetParentId format.').nullable().optional(),
    position: z.enum(['top', 'bottom']).optional(),
    afterBlockId: z.string().uuid('Invalid afterBlockId format.').nullable().optional(),
    beforeBlockId: z.string().uuid('Invalid beforeBlockId format.').nullable().optional(),
    version: z.number().int().min(1, 'version must be a positive integer.'),
  })
  .strip()
  .refine((body) => !(body.afterBlockId && body.beforeBlockId), {
    message: 'Specify either afterBlockId or beforeBlockId, not both.',
  });

export const listRevisionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateBlockInput = z.infer<typeof createBlockBodySchema>;
export type UpdateBlockInput = z.infer<typeof updateBlockBodySchema>;
export type MoveBlockInput = z.infer<typeof moveBlockBodySchema>;
export type ListRevisionsQuery = z.infer<typeof listRevisionsQuerySchema>;

export function validateBlockDataByType(type: BlockType, rawData: unknown): Record<string, unknown> {
  switch (type) {
    case BlockType.HEADING:
      return headingDataSchema.parse(rawData);
    case BlockType.TEXT:
      return textDataSchema.parse(rawData);
    case BlockType.POST:
      return postDataSchema.parse(rawData);
    case BlockType.IMAGE:
      return imageDataSchema.parse(rawData);
    case BlockType.CHECKLIST:
      return checklistDataSchema.parse(rawData);
    case BlockType.TOGGLE:
      return toggleDataSchema.parse(rawData);
    default: {
      const exhaustive: never = type;
      throw new Error(`Unsupported block type: ${String(exhaustive)}`);
    }
  }
}

export function extractSearchText(type: BlockType, data: Record<string, unknown>): string {
  switch (type) {
    case BlockType.HEADING:
    case BlockType.TEXT:
      return String(data.text ?? '');
    case BlockType.POST: {
      const tags = Array.isArray(data.tags) ? data.tags.join(' ') : '';
      return [data.title, data.body, tags].filter(Boolean).join(' ');
    }
    case BlockType.IMAGE:
      return [data.alt, data.caption].filter(Boolean).join(' ');
    case BlockType.CHECKLIST: {
      const items = Array.isArray(data.items)
        ? (data.items as Array<{ text?: string }>).map((i) => i.text ?? '')
        : [];
      return items.filter(Boolean).join(' ');
    }
    case BlockType.TOGGLE:
      return String(data.title ?? '');
    default:
      return '';
  }
}
