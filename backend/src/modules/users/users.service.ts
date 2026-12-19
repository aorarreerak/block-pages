import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { sseHub } from '../realtime/sseHub';
import { AppError } from '../../utils/appError';
import { SAFE_USER_SELECT, toSafeUser } from '../../utils/userSerializer';
import { ListUsersQuery, UpdateUserInput } from './users.schema';

async function ensureAnotherActiveSuperAdminExists(
  tx: Prisma.TransactionClient,
  excludedUserId: string
) {
  const remainingCount = await tx.user.count({
    where: {
      id: { not: excludedUserId },
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      deletedAt: null,
    },
  });

  if (remainingCount === 0) {
    throw new AppError(
      400,
      'LAST_SUPER_ADMIN',
      'System must retain at least one active Super Admin.'
    );
  }
}

export async function listUsers(query: ListUsersQuery) {
  const { page, limit, search, isActive, role } = query;

  const where: Prisma.UserWhereInput = {
    deletedAt: null,
    ...(isActive !== undefined ? { isActive } : {}),
    ...(role !== undefined ? { role } : {}),
    ...(search
      ? {
          OR: [
            { username: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: SAFE_USER_SELECT,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getUserById(userId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    select: SAFE_USER_SELECT,
  });

  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }

  return user;
}

export async function setUserActiveStatus(
  targetUserId: string,
  isActive: boolean,
  actorUserId: string
) {
  const updatedUser = await prisma.$transaction(async (tx) => {
    const target = await tx.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
    });

    if (!target) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    }

    if (targetUserId === actorUserId && !isActive) {
      throw new AppError(400, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own account.');
    }

    if (target.role === UserRole.SUPER_ADMIN && target.isActive && !isActive) {
      await ensureAnotherActiveSuperAdminExists(tx, targetUserId);
    }

    const updated = await tx.user.update({
      where: { id: targetUserId },
      data: { isActive },
    });

    return toSafeUser(updated);
  });

  if (!isActive) {
    sseHub.disconnectUserAllPages(targetUserId, 'USER_DEACTIVATED');
  }

  return updatedUser;
}

export async function updateUser(
  targetUserId: string,
  input: UpdateUserInput,
  actorUserId: string
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const target = await tx.user.findFirst({
        where: { id: targetUserId, deletedAt: null },
      });

      if (!target) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      }

      if (targetUserId === actorUserId) {
        if (input.isActive === false) {
          throw new AppError(
            400,
            'CANNOT_DEACTIVATE_SELF',
            'You cannot deactivate your own account.'
          );
        }
        if (input.role && input.role !== UserRole.SUPER_ADMIN) {
          throw new AppError(
            400,
            'CANNOT_DEMOTE_SELF',
            'You cannot remove your own Super Admin role.'
          );
        }
      }

      const willLoseActiveSuperAdmin =
        target.role === UserRole.SUPER_ADMIN &&
        target.isActive &&
        (input.role === UserRole.GENERAL_USER || input.isActive === false);

      if (willLoseActiveSuperAdmin) {
        await ensureAnotherActiveSuperAdminExists(tx, targetUserId);
      }

      const updated = await tx.user.update({
        where: { id: targetUserId },
        data: {
          ...(input.username !== undefined ? { username: input.username } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.role !== undefined ? { role: input.role } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      return toSafeUser(updated);
    }).then((user) => {
      if (input.isActive === false) {
        sseHub.disconnectUserAllPages(targetUserId, 'USER_DEACTIVATED');
      }
      return user;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email is already in use by another user.');
    }
    throw err;
  }
}

export async function softDeleteUser(targetUserId: string, actorUserId: string) {
  if (targetUserId === actorUserId) {
    throw new AppError(400, 'CANNOT_DELETE_SELF', 'You cannot delete your own account.');
  }

  const deletedUser = await prisma.$transaction(async (tx) => {
    const target = await tx.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
    });

    if (!target) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    }

    if (target.role === UserRole.SUPER_ADMIN && target.isActive) {
      await ensureAnotherActiveSuperAdminExists(tx, targetUserId);
    }

    const deleted = await tx.user.update({
      where: { id: targetUserId },
      data: {
        isActive: false,
        deletedAt: new Date(),
      },
      select: {
        id: true,
        deletedAt: true,
      },
    });

    return deleted;
  });

  sseHub.disconnectUserAllPages(targetUserId, 'USER_DELETED');

  return deletedUser;
}
