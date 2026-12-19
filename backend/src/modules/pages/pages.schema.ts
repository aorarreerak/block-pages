import { PageRole } from '@prisma/client';
import { z } from 'zod';

export const pageIdParamSchema = z.object({
  id: z.string().uuid('Invalid page ID format.'),
});

export const publicSlugParamSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1, 'Public slug is required.')
    .max(100, 'Public slug is too long.'),
});

export const pagePermissionUserParamSchema = z.object({
  id: z.string().uuid('Invalid page ID format.'),
  userId: z.string().uuid('Invalid user ID format.'),
});

export const createPageBodySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Page title is required.')
      .max(255, 'Page title must be at most 255 characters.'),
  })
  .strip();

export const listPagesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
  scope: z.enum(['all', 'owned', 'shared']).default('all'),
});

export const updatePageBodySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Page title cannot be empty.')
      .max(255, 'Page title must be at most 255 characters.')
      .optional(),
    isPublished: z.boolean().optional(),
  })
  .strip()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one updatable field (title or isPublished) must be provided.',
  });

export const sharePageBodySchema = z
  .object({
    userId: z.string().uuid('Invalid user ID format.').optional(),
    email: z
      .string()
      .trim()
      .email('Invalid email format.')
      .transform((v) => v.toLowerCase())
      .optional(),
    role: z.nativeEnum(PageRole),
  })
  .strip()
  .refine((data) => Boolean(data.userId || data.email), {
    message: 'Either userId or email must be provided.',
  });

export const updatePermissionBodySchema = z
  .object({
    role: z.nativeEnum(PageRole),
  })
  .strip();

export type CreatePageInput = z.infer<typeof createPageBodySchema>;
export type ListPagesQuery = z.infer<typeof listPagesQuerySchema>;
export type UpdatePageInput = z.infer<typeof updatePageBodySchema>;
export type SharePageInput = z.infer<typeof sharePageBodySchema>;
export type UpdatePermissionInput = z.infer<typeof updatePermissionBodySchema>;
