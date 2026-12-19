import { Router } from 'express';
import { validate } from '../../middlewares/validate.middleware';
import { getPublicPageHandler } from './pages.controller';
import { publicSlugParamSchema } from './pages.schema';

export const publicPagesRouter = Router();

publicPagesRouter.get(
  '/:slug',
  validate({ params: publicSlugParamSchema }),
  getPublicPageHandler
);
