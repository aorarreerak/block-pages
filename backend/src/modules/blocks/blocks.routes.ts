import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import {
  deleteBlockHandler,
  getBlockByIdHandler,
  listBlockRevisionsHandler,
  moveBlockHandler,
  restoreBlockHandler,
  updateBlockHandler,
} from './blocks.controller';
import {
  blockIdParamSchema,
  listRevisionsQuerySchema,
  moveBlockBodySchema,
  updateBlockBodySchema,
} from './blocks.schema';

export const blocksRouter = Router();

blocksRouter.use(requireAuth);

blocksRouter.get('/:id', validate({ params: blockIdParamSchema }), getBlockByIdHandler);

blocksRouter.patch(
  '/:id',
  validate({ params: blockIdParamSchema, body: updateBlockBodySchema }),
  updateBlockHandler
);

blocksRouter.post(
  '/:id/move',
  validate({ params: blockIdParamSchema, body: moveBlockBodySchema }),
  moveBlockHandler
);

blocksRouter.delete('/:id', validate({ params: blockIdParamSchema }), deleteBlockHandler);

blocksRouter.post(
  '/:id/restore',
  validate({ params: blockIdParamSchema }),
  restoreBlockHandler
);

blocksRouter.get(
  '/:id/revisions',
  validate({ params: blockIdParamSchema, query: listRevisionsQuerySchema }),
  listBlockRevisionsHandler
);
