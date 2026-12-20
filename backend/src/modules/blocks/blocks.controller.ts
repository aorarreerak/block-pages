import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { AppError } from '../../utils/appError';
import { attachSignedImageUrls } from '../uploads/imageAccess';
import {
  CreateBlockInput,
  ListRevisionsQuery,
  MoveBlockInput,
  UpdateBlockInput,
} from './blocks.schema';
import {
  createBlock,
  getBlockById,
  listBlockRevisions,
  listTrashBlocks,
  moveBlock,
  restoreBlock,
  softDeleteBlock,
  updateBlock,
} from './blocks.service';

function parseRequiredVersion(req: Request): number {
  const bodyVersion = req.body?.version;
  if (typeof bodyVersion === 'number' && Number.isInteger(bodyVersion) && bodyVersion >= 1) {
    return bodyVersion;
  }

  const ifMatch = req.headers['if-match'];
  if (typeof ifMatch === 'string') {
    const cleaned = ifMatch.trim().replace(/^W\//i, '').replace(/^"|"$/g, '');
    const parsed = Number(cleaned);
    if (Number.isInteger(parsed) && parsed >= 1) {
      return parsed;
    }
  }

  throw new AppError(
    400,
    'VERSION_REQUIRED',
    'A positive integer version is required in request body or If-Match header for optimistic locking.'
  );
}

export async function createBlockHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const block = await createBlock(
      req.pageContext!.page.id,
      req.user!,
      req.body as CreateBlockInput
    );
    attachSignedImageUrls(req, block, {
      scope: 'page',
      pageId: block.pageId,
      uid: req.user!.id,
    });
    return sendSuccess(res, block, 201);
  } catch (err) {
    return next(err);
  }
}

export async function getBlockByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const block = await getBlockById(req.params.id as string, req.user!);
    attachSignedImageUrls(req, block, {
      scope: 'page',
      pageId: block.pageId,
      uid: req.user!.id,
    });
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
    attachSignedImageUrls(req, block, {
      scope: 'page',
      pageId: block.pageId,
      uid: req.user!.id,
    });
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
    attachSignedImageUrls(req, block, {
      scope: 'page',
      pageId: block.pageId,
      uid: req.user!.id,
    });
    return sendSuccess(res, block, 200);
  } catch (err) {
    return next(err);
  }
}

export async function deleteBlockHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const expectedVersion = parseRequiredVersion(req);
    const result = await softDeleteBlock(req.params.id as string, req.user!, expectedVersion);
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
    const expectedVersion = parseRequiredVersion(req);
    const result = await restoreBlock(req.params.id as string, req.user!, expectedVersion);
    return sendSuccess(res, result, 200);
  } catch (err) {
    return next(err);
  }
}

export async function listBlockRevisionsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const query = res.locals.validatedQuery as ListRevisionsQuery;
    const { items, meta } = await listBlockRevisions(req.params.id as string, req.user!, query);
    return sendSuccess(res, items, 200, meta);
  } catch (err) {
    return next(err);
  }
}
