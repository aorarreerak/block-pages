import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middlewares/auth.middleware';
import { requirePagePermission } from '../../middlewares/pagePermission.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { rejectQueryToken, subscribePageEventsHandler } from './realtime.controller';

const pageEventsParamSchema = z.object({
  pageId: z.string().uuid('Invalid page ID format.'),
});

export const pageEventsRouter = Router({ mergeParams: true });

pageEventsRouter.get(
  '/',
  rejectQueryToken,
  requireAuth,
  validate({ params: pageEventsParamSchema }),
  requirePagePermission('VIEWER', { pageIdParam: 'pageId' }),
  subscribePageEventsHandler
);
