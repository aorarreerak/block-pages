import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { loginUser, registerUser } from './auth.service';
import { LoginInput, RegisterInput } from './auth.schema';

export async function registerHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await registerUser(req.body as RegisterInput);
    return sendSuccess(res, user, 201);
  } catch (err) {
    return next(err);
  }
}

export async function loginHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await loginUser(req.body as LoginInput);
    return sendSuccess(res, result, 200);
  } catch (err) {
    return next(err);
  }
}

export function meHandler(req: Request, res: Response) {
  return sendSuccess(res, req.user, 200);
}
