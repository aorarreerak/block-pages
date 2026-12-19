import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { SearchQuery } from './search.schema';
import { searchBlocks } from './search.service';

export async function searchBlocksHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const query = res.locals.validatedQuery as SearchQuery;
    const { items, meta } = await searchBlocks(req.user!, query);
    return sendSuccess(res, items, 200, meta);
  } catch (err) {
    return next(err);
  }
}
