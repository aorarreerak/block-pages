import bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';
import { prisma } from '../config/prisma';

export function assertTestDatabase(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error(
      `Refusing to run destructive test setup outside NODE_ENV=test (current: ${process.env.NODE_ENV}).`
    );
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL is not set for integration tests.');
  }

  let dbName = '';
  try {
    const parsed = new URL(dbUrl);
    dbName = parsed.pathname.replace(/^\//, '');
  } catch {
    throw new Error('Invalid DATABASE_URL format.');
  }

  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to run destructive test cleanup against non-test database "${dbName}". Database name must end with "_test".`
    );
  }
}

export async function clearTestDatabase(): Promise<void> {
  assertTestDatabase();
  await prisma.blockRevision.deleteMany();
  await prisma.block.deleteMany();
  await prisma.pagePermission.deleteMany();
  await prisma.page.deleteMany();
  await prisma.uploadedAsset.deleteMany();
  await prisma.user.deleteMany();
}

export async function createTestUser(params: {
  username: string;
  email: string;
  password: string;
  role?: UserRole;
  isActive?: boolean;
  deletedAt?: Date | null;
}) {
  assertTestDatabase();
  const passwordHash = await bcrypt.hash(params.password, 10);
  return prisma.user.create({
    data: {
      username: params.username,
      email: params.email.toLowerCase(),
      passwordHash,
      role: params.role ?? UserRole.GENERAL_USER,
      isActive: params.isActive ?? true,
      deletedAt: params.deletedAt ?? null,
    },
  });
}
