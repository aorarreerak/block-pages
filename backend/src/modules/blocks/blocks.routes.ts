import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { getBlockByIdHandler, updateBlockHandler } from './blocks.controller';
import { blockIdParamSchema, updateBlockBodySchema } from './blocks.schema';

export const blocksRouter = Router();

blocksRouter.use(requireAuth);

blocksRouter.get('/:id', validate({ params: blockIdParamSchema }), getBlockByIdHandler);

blocksRouter.patch(
  '/:id',
  validate({ params: blockIdParamSchema, body: updateBlockBodySchema }),
  updateBlockHandler
);
