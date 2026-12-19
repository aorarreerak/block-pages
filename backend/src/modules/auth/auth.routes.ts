import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { authRateLimiter } from '../../middlewares/rateLimit.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { loginHandler, meHandler, registerHandler } from './auth.controller';
import { loginBodySchema, registerBodySchema } from './auth.schema';

export const authRouter = Router();

authRouter.post(
  '/register',
  authRateLimiter,
  validate({ body: registerBodySchema }),
  registerHandler
);

authRouter.post(
  '/login',
  authRateLimiter,
  validate({ body: loginBodySchema }),
  loginHandler
);

authRouter.get('/me', requireAuth, meHandler);
