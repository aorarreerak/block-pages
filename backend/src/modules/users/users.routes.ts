import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { validate } from '../../middlewares/validate.middleware';
import {
  activateUserHandler,
  deleteUserHandler,
  getUserByIdHandler,
  listUsersHandler,
  updateUserHandler,
} from './users.controller';
import {
  activateUserBodySchema,
  listUsersQuerySchema,
  updateUserBodySchema,
  userIdParamSchema,
} from './users.schema';

export const adminUsersRouter = Router();

adminUsersRouter.use(requireAuth, requireRole(UserRole.SUPER_ADMIN));

adminUsersRouter.get('/', validate({ query: listUsersQuerySchema }), listUsersHandler);

adminUsersRouter.get('/:id', validate({ params: userIdParamSchema }), getUserByIdHandler);

adminUsersRouter.patch(
  '/:id/activate',
  validate({ params: userIdParamSchema, body: activateUserBodySchema }),
  activateUserHandler
);

adminUsersRouter.patch(
  '/:id',
  validate({ params: userIdParamSchema, body: updateUserBodySchema }),
  updateUserHandler
);

adminUsersRouter.delete('/:id', validate({ params: userIdParamSchema }), deleteUserHandler);
