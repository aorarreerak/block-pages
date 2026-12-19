import { z } from 'zod';

export const searchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Search keyword (q) is required.')
    .max(100, 'Search keyword must be at most 100 characters.'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  pageId: z.string().uuid('Invalid pageId format.').optional(),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;
