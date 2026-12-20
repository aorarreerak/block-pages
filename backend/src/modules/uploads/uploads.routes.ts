import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { imageUploadMiddleware, serveImageHandler, uploadImageHandler } from './uploads.controller';

export const uploadsRouter = Router();

// Signed, permission-verified image delivery endpoint (supports <img src> without custom headers)
uploadsRouter.get('/images/:assetId', serveImageHandler);

uploadsRouter.use(requireAuth);

uploadsRouter.post('/images', imageUploadMiddleware, uploadImageHandler);
