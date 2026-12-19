import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { searchBlocksHandler } from './search.controller';
import { searchQuerySchema } from './search.schema';

export const searchRouter = Router();

searchRouter.use(requireAuth);

searchRouter.get('/', validate({ query: searchQuerySchema }), searchBlocksHandler);
