import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { CreateBlockInput, UpdateBlockInput } from './blocks.schema';
import { createBlock, getBlockById, updateBlock } from './blocks.service';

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
