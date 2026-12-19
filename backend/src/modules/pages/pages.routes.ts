import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { requirePagePermission } from '../../middlewares/pagePermission.middleware';
import { validate } from '../../middlewares/validate.middleware';
import {
  createPageHandler,
  deletePageHandler,
  getPageByIdHandler,
  listPagesHandler,
  listPermissionsHandler,
  revokePermissionHandler,
  sharePageHandler,
  updatePageHandler,
  updatePermissionHandler,
} from './pages.controller';
import {
  createPageBodySchema,
  listPagesQuerySchema,
  pageIdParamSchema,
  pagePermissionUserParamSchema,
  sharePageBodySchema,
  updatePageBodySchema,
  updatePermissionBodySchema,
} from './pages.schema';

export const pagesRouter = Router();

pagesRouter.use(requireAuth);

pagesRouter.post('/', validate({ body: createPageBodySchema }), createPageHandler);

pagesRouter.get('/', validate({ query: listPagesQuerySchema }), listPagesHandler);

pagesRouter.get(
  '/:id',
  validate({ params: pageIdParamSchema }),
  requirePagePermission('VIEWER'),
  getPageByIdHandler
);

pagesRouter.patch(
  '/:id',
  validate({ params: pageIdParamSchema, body: updatePageBodySchema }),
  requirePagePermission('EDITOR'),
  updatePageHandler
);

pagesRouter.delete(
  '/:id',
  validate({ params: pageIdParamSchema }),
  requirePagePermission('OWNER'),
  deletePageHandler
);

pagesRouter.get(
  '/:id/permissions',
  validate({ params: pageIdParamSchema }),
  requirePagePermission('OWNER'),
  listPermissionsHandler
);

pagesRouter.post(
  '/:id/permissions',
  validate({ params: pageIdParamSchema, body: sharePageBodySchema }),
  requirePagePermission('OWNER'),
  sharePageHandler
);

pagesRouter.patch(
  '/:id/permissions/:userId',
  validate({ params: pagePermissionUserParamSchema, body: updatePermissionBodySchema }),
  requirePagePermission('OWNER'),
  updatePermissionHandler
);

pagesRouter.delete(
  '/:id/permissions/:userId',
  validate({ params: pagePermissionUserParamSchema }),
  requirePagePermission('OWNER'),
  revokePermissionHandler
);
