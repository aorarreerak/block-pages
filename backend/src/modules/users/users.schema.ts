import { UserRole } from '@prisma/client';
import { z } from 'zod';

export const userIdParamSchema = z.object({
  id: z.string().uuid('Invalid user ID format.'),
});

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  role: z.nativeEnum(UserRole).optional(),
});

export const activateUserBodySchema = z
  .object({
    isActive: z.boolean(),
  })
  .strip();

export const updateUserBodySchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(4, 'Username must be at least 4 characters.')
      .max(20, 'Username must be at most 20 characters.')
      .optional(),
    email: z
      .string()
      .trim()
      .email('Invalid email format.')
      .max(255, 'Email must be at most 255 characters.')
      .transform((value) => value.toLowerCase())
      .optional(),
    role: z.nativeEnum(UserRole).optional(),
    isActive: z.boolean().optional(),
  })
  .strip()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one updatable field must be provided.',
  });

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type ActivateUserInput = z.infer<typeof activateUserBodySchema>;
export type UpdateUserInput = z.infer<typeof updateUserBodySchema>;
