import bcrypt from 'bcryptjs';
import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/appError';
import { signAccessToken } from '../../utils/jwt';
import { toSafeUser } from '../../utils/userSerializer';
import { LoginInput, RegisterInput } from './auth.schema';

const BCRYPT_ROUNDS = 12;

export async function registerUser(input: RegisterInput) {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email is already registered.');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  try {
    const user = await prisma.user.create({
      data: {
        username: input.username,
        email: input.email,
        passwordHash,
        role: UserRole.GENERAL_USER,
        isActive: false,
      },
    });

    return toSafeUser(user);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email is already registered.');
    }
    throw err;
  }
}

export async function loginUser(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  });

  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
  if (!isPasswordValid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  if (user.deletedAt !== null) {
    throw new AppError(403, 'ACCOUNT_DELETED', 'This account has been deleted.');
  }

  if (!user.isActive) {
    throw new AppError(
      403,
      'ACCOUNT_INACTIVE',
      'Account is pending activation by a Super Admin.'
    );
  }

  const token = signAccessToken({ sub: user.id, role: user.role });

  return {
    token,
    user: toSafeUser(user),
  };
}
