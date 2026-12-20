import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { attachSignedImageUrls } from '../uploads/imageAccess';
import {
  CreatePageInput,
  ListPagesQuery,
  SharePageInput,
  UpdatePageInput,
  UpdatePermissionInput,
} from './pages.schema';
import {
  createPage,
  deletePage,
  getPageById,
  getPublicPageBySlug,
  listAccessiblePages,
  listPagePermissions,
  revokePagePermission,
  sharePage,
  updatePage,
  updatePagePermission,
} from './pages.service';

export async function createPageHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const page = await createPage(req.user!, req.body as CreatePageInput);
    return sendSuccess(res, page, 201);
  } catch (err) {
    return next(err);
  }
}

export async function listPagesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const query = res.locals.validatedQuery as ListPagesQuery;
    const { items, meta } = await listAccessiblePages(req.user!, query);
    return sendSuccess(res, items, 200, meta);
  } catch (err) {
    return next(err);
  }
}

export async function getPageByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const page = await getPageById(req.pageContext!);
    attachSignedImageUrls(req, page, {
      scope: 'page',
      pageId: req.pageContext!.page.id,
      uid: req.user!.id,
    });
    return sendSuccess(res, page, 200);
  } catch (err) {
    return next(err);
  }
}

export async function getPublicPageHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const slug = req.params.slug as string;
    const page = await getPublicPageBySlug(slug);
    attachSignedImageUrls(req, page, { scope: 'public', slug });
    return sendSuccess(res, page, 200);
  } catch (err) {
    return next(err);
  }
}

export async function updatePageHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const updated = await updatePage(req.pageContext!, req.body as UpdatePageInput);
    return sendSuccess(res, updated, 200);
  } catch (err) {
    return next(err);
  }
}

export async function deletePageHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await deletePage(req.pageContext!.page.id);
    return sendSuccess(res, result, 200);
  } catch (err) {
    return next(err);
  }
}

export async function listPermissionsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const permissions = await listPagePermissions(req.pageContext!.page.id);
    return sendSuccess(res, permissions, 200);
  } catch (err) {
    return next(err);
  }
}

export async function sharePageHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const permission = await sharePage(
      req.pageContext!.page,
      req.user!.id,
      req.body as SharePageInput
    );
    return sendSuccess(res, permission, 201);
  } catch (err) {
    return next(err);
  }
}

export async function updatePermissionHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const { role } = req.body as UpdatePermissionInput;
    const updated = await updatePagePermission(
      req.pageContext!.page.id,
      req.params.userId as string,
      role
    );
    return sendSuccess(res, updated, 200);
  } catch (err) {
    return next(err);
  }
}

export async function revokePermissionHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await revokePagePermission(
      req.pageContext!.page.id,
      req.params.userId as string
    );
    return sendSuccess(res, result, 200);
  } catch (err) {
    return next(err);
  }
}
