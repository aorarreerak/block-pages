import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

const INSECURE_PLACEHOLDERS = new Set(['ChangeMeAdmin123!', 'ChangeMeUser123!']);

async function main() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@blockpages.example').trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const userPassword = process.env.SEED_USER_PASSWORD;

  if (!adminPassword || !userPassword) {
    throw new Error(
      'SEED_ADMIN_PASSWORD and SEED_USER_PASSWORD must be set in environment variables before running seed.'
    );
  }

  if (adminPassword.length < 8 || userPassword.length < 8) {
    throw new Error('Seed passwords must be at least 8 characters long.');
  }

  if (
    nodeEnv === 'production' &&
    (INSECURE_PLACEHOLDERS.has(adminPassword) || INSECURE_PLACEHOLDERS.has(userPassword))
  ) {
    throw new Error('Refusing to seed placeholder example passwords in production.');
  }

  const adminHash = await bcrypt.hash(adminPassword, 12);
  const userHash = await bcrypt.hash(userPassword, 12);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      deletedAt: null,
    },
    create: {
      username: 'superadmin',
      email: adminEmail,
      passwordHash: adminHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
    },
  });

  await prisma.user.upsert({
    where: { email: 'alice@blockpages.example' },
    update: {
      role: UserRole.GENERAL_USER,
      isActive: true,
      deletedAt: null,
    },
    create: {
      username: 'alice_dev',
      email: 'alice@blockpages.example',
      passwordHash: userHash,
      role: UserRole.GENERAL_USER,
      isActive: true,
    },
  });

  await prisma.user.upsert({
    where: { email: 'bob@blockpages.example' },
    update: {
      role: UserRole.GENERAL_USER,
      isActive: true,
      deletedAt: null,
    },
    create: {
      username: 'bob_editor',
      email: 'bob@blockpages.example',
      passwordHash: userHash,
      role: UserRole.GENERAL_USER,
      isActive: true,
    },
  });

  console.log('Seed completed: 1 Super Admin + 2 General Users ready.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
