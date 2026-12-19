import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@blockpages.local';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const userPassword = process.env.SEED_USER_PASSWORD;

  if (!adminPassword || !userPassword) {
    throw new Error(
      'SEED_ADMIN_PASSWORD and SEED_USER_PASSWORD must be set in environment variables before running seed.'
    );
  }

  const adminHash = await bcrypt.hash(adminPassword, 12);
  const userHash = await bcrypt.hash(userPassword, 12);

  await prisma.user.upsert({
    where: { email: adminEmail.toLowerCase() },
    update: {},
    create: {
      username: 'superadmin',
      email: adminEmail.toLowerCase(),
      passwordHash: adminHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
    },
  });

  await prisma.user.upsert({
    where: { email: 'alice@blockpages.local' },
    update: {},
    create: {
      username: 'alice_dev',
      email: 'alice@blockpages.local',
      passwordHash: userHash,
      role: UserRole.GENERAL_USER,
      isActive: true,
    },
  });

  await prisma.user.upsert({
    where: { email: 'bob@blockpages.local' },
    update: {},
    create: {
      username: 'bob_editor',
      email: 'bob@blockpages.local',
      passwordHash: userHash,
      role: UserRole.GENERAL_USER,
      isActive: true,
    },
  });

  console.log('Seed completed: Super Admin + 2 General Users ready.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
