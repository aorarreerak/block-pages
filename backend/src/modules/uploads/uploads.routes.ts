import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { imageUploadMiddleware, uploadImageHandler } from './uploads.controller';

export const uploadsRouter = Router();

uploadsRouter.use(requireAuth);

uploadsRouter.post('/images', imageUploadMiddleware, uploadImageHandler);
