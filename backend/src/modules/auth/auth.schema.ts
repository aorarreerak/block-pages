import { z } from 'zod';

export const registerBodySchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(4, 'Username must be at least 4 characters.')
      .max(20, 'Username must be at most 20 characters.'),
    email: z
      .string()
      .trim()
      .email('Invalid email format.')
      .max(255, 'Email must be at most 255 characters.')
      .transform((value) => value.toLowerCase()),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128, 'Password must be at most 128 characters.'),
  })
  .strip();

export const loginBodySchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('Invalid email format.')
      .transform((value) => value.toLowerCase()),
    password: z.string().min(1, 'Password is required.'),
  })
  .strip();

export type RegisterInput = z.infer<typeof registerBodySchema>;
export type LoginInput = z.infer<typeof loginBodySchema>;
