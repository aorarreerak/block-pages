import { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/appError';
import { sseHub } from './sseHub';

export function rejectQueryToken(req: Request, _res: Response, next: NextFunction) {
  if (req.query && ('token' in req.query || 'access_token' in req.query || 'jwt' in req.query)) {
    return next(
      new AppError(
        400,
        'TOKEN_IN_QUERY_FORBIDDEN',
        'Authentication tokens must not be passed in the URL query string. Use the Authorization header.'
      )
    );
  }
  return next();
}

export function subscribePageEventsHandler(req: Request, res: Response) {
  const pageId = req.pageContext!.page.id;
  const userId = req.user!.id;

  const cleanup = sseHub.subscribe({
    pageId,
    userId,
    res,
    tokenExpMs: req.tokenExpMs,
  });

  req.on('close', cleanup);
}
