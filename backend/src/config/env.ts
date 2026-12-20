import 'dotenv/config';
import { z } from 'zod';

const INSECURE_DEFAULTS = new Set([
  'development-only-jwt-secret-key',
  'replace-with-a-strong-random-secret-at-least-32-chars',
  'change-this-secret-in-env-at-least-32-chars',
  'test-only-secret-key-at-least-32-characters',
]);

const INSECURE_SEED_PASSWORDS = new Set([
  'ChangeMeAdmin123!',
  'ChangeMeUser123!',
]);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().optional(),
  DIRECT_URL: z.string().optional(),
  JWT_SECRET: z.string().min(16).default('development-only-jwt-secret-key'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().optional(),
  SEED_USER_PASSWORD: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const config = parsed.data;

if (config.NODE_ENV === 'production') {
  const errors: string[] = [];

  if (!config.DATABASE_URL) {
    errors.push('DATABASE_URL is required in production.');
  }

  if (!config.DIRECT_URL) {
    errors.push('DIRECT_URL is required in production for Prisma migrations (e.g. Neon direct connection).');
  }

  const corsOrigins = config.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (corsOrigins.length === 0 || corsOrigins.includes('*')) {
    errors.push('CORS_ORIGIN in production must specify explicit origin(s) and must not be "*".');
  }

  if (config.JWT_SECRET.length < 32 || INSECURE_DEFAULTS.has(config.JWT_SECRET)) {
    errors.push(
      'JWT_SECRET in production must be at least 32 characters and must not use a default/example value.'
    );
  }

  if (
    (config.SEED_ADMIN_PASSWORD && INSECURE_SEED_PASSWORDS.has(config.SEED_ADMIN_PASSWORD)) ||
    (config.SEED_USER_PASSWORD && INSECURE_SEED_PASSWORDS.has(config.SEED_USER_PASSWORD))
  ) {
    errors.push('Example seed credentials are not allowed in production.');
  }

  if (errors.length > 0) {
    console.error('Production security configuration check failed:', errors);
    process.exit(1);
  }
}

export const env = config;
