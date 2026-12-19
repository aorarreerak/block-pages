import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import {
  getUserById,
  listUsers,
  setUserActiveStatus,
  softDeleteUser,
  updateUser,
} from './users.service';
import { ActivateUserInput, ListUsersQuery, UpdateUserInput } from './users.schema';

export async function listUsersHandler(_req: Request, res: Response, next: NextFunction) {
  try {
    const query = res.locals.validatedQuery as ListUsersQuery;
    const { items, meta } = await listUsers(query);
    return sendSuccess(res, items, 200, meta);
  } catch (err) {
    return next(err);
  }
}

export async function getUserByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await getUserById(req.params.id as string);
    return sendSuccess(res, user, 200);
  } catch (err) {
    return next(err);
  }
}

export async function activateUserHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const { isActive } = req.body as ActivateUserInput;
    const updated = await setUserActiveStatus(
      req.params.id as string,
      isActive,
      req.user!.id
    );
    return sendSuccess(res, updated, 200);
  } catch (err) {
    return next(err);
  }
}

export async function updateUserHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const updated = await updateUser(
      req.params.id as string,
      req.body as UpdateUserInput,
      req.user!.id
    );
    return sendSuccess(res, updated, 200);
  } catch (err) {
    return next(err);
  }
}

export async function deleteUserHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const deleted = await softDeleteUser(req.params.id as string, req.user!.id);
    return sendSuccess(res, deleted, 200);
  } catch (err) {
    return next(err);
  }
}
