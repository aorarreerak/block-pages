import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { CreateBlockInput, MoveBlockInput, UpdateBlockInput } from './blocks.schema';
import {
  createBlock,
  getBlockById,
  listTrashBlocks,
  moveBlock,
  restoreBlock,
  softDeleteBlock,
  updateBlock,
} from './blocks.service';

export async function createBlockHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const block = await createBlock(
      req.pageContext!.page.id,
      req.user!,
      req.body as CreateBlockInput
    );
    return sendSuccess(res, block, 201);
  } catch (err) {
    return next(err);
  }
}

export async function getBlockByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const block = await getBlockById(req.params.id as string, req.user!);
    return sendSuccess(res, block, 200);
  } catch (err) {
    return next(err);
  }
}

export async function updateBlockHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const block = await updateBlock(
      req.params.id as string,
      req.user!,
      req.body as UpdateBlockInput
    );
    return sendSuccess(res, block, 200);
  } catch (err) {
    return next(err);
  }
}

export async function moveBlockHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const block = await moveBlock(
      req.params.id as string,
      req.user!,
      req.body as MoveBlockInput
    );
    return sendSuccess(res, block, 200);
  } catch (err) {
    return next(err);
  }
}

export async function deleteBlockHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await softDeleteBlock(req.params.id as string, req.user!);
    return sendSuccess(res, result, 200);
  } catch (err) {
    return next(err);
  }
}

export async function listTrashBlocksHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const items = await listTrashBlocks(req.pageContext!.page.id);
    return sendSuccess(res, items, 200);
  } catch (err) {
    return next(err);
  }
}

export async function restoreBlockHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await restoreBlock(req.params.id as string, req.user!);
    return sendSuccess(res, result, 200);
  } catch (err) {
    return next(err);
  }
}
