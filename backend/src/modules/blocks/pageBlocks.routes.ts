import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { requirePagePermission } from '../../middlewares/pagePermission.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { createBlockHandler, listTrashBlocksHandler } from './blocks.controller';
import { createBlockBodySchema, pageIdBlocksParamSchema } from './blocks.schema';

export const pageBlocksRouter = Router({ mergeParams: true });

pageBlocksRouter.use(requireAuth);

pageBlocksRouter.post(
  '/',
  validate({ params: pageIdBlocksParamSchema, body: createBlockBodySchema }),
  requirePagePermission('EDITOR', { pageIdParam: 'pageId' }),
  createBlockHandler
);

pageBlocksRouter.get(
  '/trash',
  validate({ params: pageIdBlocksParamSchema }),
  requirePagePermission('EDITOR', { pageIdParam: 'pageId' }),
  listTrashBlocksHandler
);
