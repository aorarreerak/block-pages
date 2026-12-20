import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { openApiSpec } from './config/swagger';
import { healthRouter } from './modules/health/health.routes';
import { authRouter } from './modules/auth/auth.routes';
import { adminUsersRouter } from './modules/users/users.routes';
import { pagesRouter } from './modules/pages/pages.routes';
import { publicPagesRouter } from './modules/pages/publicPages.routes';
import { pageBlocksRouter } from './modules/blocks/pageBlocks.routes';
import { blocksRouter } from './modules/blocks/blocks.routes';
import { uploadsRouter } from './modules/uploads/uploads.routes';
import { searchRouter } from './modules/search/search.routes';
import { pageEventsRouter } from './modules/realtime/realtime.routes';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  const allowedCorsOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedCorsOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.get('/api/docs.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use(
    '/api/docs',
    helmet({ contentSecurityPolicy: false }),
    swaggerUi.serve,
    swaggerUi.setup(openApiSpec)
  );

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/admin/users', adminUsersRouter);
  app.use('/api/pages/:pageId/blocks', pageBlocksRouter);
  app.use('/api/pages/:pageId/events', pageEventsRouter);
  app.use('/api/pages', pagesRouter);
  app.use('/api/public/pages', publicPagesRouter);
  app.use('/api/blocks', blocksRouter);
  app.use('/api/uploads', uploadsRouter);
  app.use('/api/search', searchRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
