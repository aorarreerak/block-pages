import { BlockType, UserRole } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { resolveEffectivePageRole } from '../../middlewares/pagePermission.middleware';
import { sendSuccess } from '../../utils/apiResponse';
import { AppError } from '../../utils/appError';
import {
  getRequestApiOrigin,
  ImageDeliveryScope,
  signAssetDeliveryUrl,
  verifyAssetDeliverySignature,
} from './imageAccess';
import {
  AllowedImageMime,
  detectImageMimeFromMagicBytes,
  fetchImageFromStorage,
  MAX_IMAGE_BYTES,
  uploadImageToStorage,
} from './imageStorage';

const ALLOWED_DECLARED_MIMES = new Set<string>(['image/jpeg', 'image/png', 'image/webp']);
const uuidSchema = z.string().uuid('A valid pageId UUID is required for image upload.');

export const imageUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
}).single('file');

export async function uploadImageHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = req.user!;
    const rawPageId =
      typeof req.body?.pageId === 'string'
        ? req.body.pageId
        : typeof req.query?.pageId === 'string'
          ? req.query.pageId
          : undefined;

    const parsedPageId = uuidSchema.safeParse(rawPageId);
    if (!parsedPageId.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'A valid pageId UUID is required.');
    }

    const page = await prisma.page.findUnique({
      where: { id: parsedPageId.data },
      select: { id: true, ownerId: true },
    });

    if (!page) {
      throw new AppError(404, 'PAGE_NOT_FOUND', 'Page not found.');
    }

    const effectiveRole = await resolveEffectivePageRole(
      page.id,
      page.ownerId,
      actor.id,
      actor.role
    );

    if (!effectiveRole || effectiveRole === 'VIEWER') {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You do not have edit permission on this page to upload images.'
      );
    }

    const file = req.file;
    if (!file) {
      throw new AppError(400, 'FILE_REQUIRED', 'Image file is required under field "file".');
    }

    if (file.size === 0) {
      throw new AppError(400, 'EMPTY_FILE', 'Uploaded file cannot be empty.');
    }

    if (file.size > MAX_IMAGE_BYTES) {
      throw new AppError(413, 'FILE_TOO_LARGE', 'Image file size must not exceed 5 MB.');
    }

    if (!ALLOWED_DECLARED_MIMES.has(file.mimetype)) {
      throw new AppError(
        400,
        'INVALID_FILE_TYPE',
        'Only JPG/JPEG, PNG, and WebP images are allowed.'
      );
    }

    const detectedMime = detectImageMimeFromMagicBytes(file.buffer);
    if (!detectedMime || detectedMime !== (file.mimetype as AllowedImageMime)) {
      throw new AppError(
        400,
        'INVALID_FILE_SIGNATURE',
        'File binary signature does not match an allowed image format (JPG, PNG, or WebP).'
      );
    }

    const uploaded = await uploadImageToStorage(file.buffer, detectedMime);

    const asset = await prisma.uploadedAsset.create({
      data: {
        uploadedById: actor.id,
        publicId: uploaded.publicId,
        url: uploaded.url,
        mimeType: detectedMime,
        sizeBytes: file.size,
      },
      select: {
        id: true,
        url: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
      },
    });

    const responseAsset =
      env.NODE_ENV === 'test'
        ? asset
        : {
            ...asset,
            url: signAssetDeliveryUrl({
              apiOrigin: getRequestApiOrigin(req),
              assetId: asset.id,
              scope: 'preview',
              uid: actor.id,
            }),
          };

    return sendSuccess(res, responseAsset, 201);
  } catch (err) {
    return next(err);
  }
}

const deliveryScopeSchema = z.enum(['preview', 'page', 'public']);

async function pageHasActiveImageAsset(pageId: string, assetId: string): Promise<boolean> {
  const match = await prisma.block.findFirst({
    where: {
      pageId,
      type: BlockType.IMAGE,
      deletedAt: null,
      data: {
        path: ['assetId'],
        equals: assetId,
      },
    },
    select: { id: true },
  });
  return Boolean(match);
}

export async function serveImageHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const parsedAssetId = uuidSchema.safeParse(req.params.assetId);
    if (!parsedAssetId.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid asset ID.');
    }

    const parsedScope = deliveryScopeSchema.safeParse(req.query.scope);
    const rawExp = typeof req.query.exp === 'string' ? Number(req.query.exp) : NaN;
    const rawSig = typeof req.query.sig === 'string' ? req.query.sig : '';
    const pageId = typeof req.query.pageId === 'string' ? req.query.pageId : undefined;
    const slug = typeof req.query.slug === 'string' ? req.query.slug : undefined;
    const uid = typeof req.query.uid === 'string' ? req.query.uid : undefined;

    if (!parsedScope.success || !rawSig) {
      throw new AppError(403, 'FORBIDDEN', 'Missing or invalid image access signature.');
    }

    const scope: ImageDeliveryScope = parsedScope.data;
    const assetId = parsedAssetId.data;

    const validSig = verifyAssetDeliverySignature({
      assetId,
      scope,
      pageId,
      slug,
      uid,
      exp: rawExp,
      sig: rawSig,
    });

    if (!validSig) {
      throw new AppError(403, 'FORBIDDEN', 'Image access link is invalid or has expired.');
    }

    const asset = await prisma.uploadedAsset.findUnique({
      where: { id: assetId },
      select: {
        id: true,
        uploadedById: true,
        publicId: true,
        url: true,
        mimeType: true,
      },
    });

    if (!asset) {
      throw new AppError(404, 'ASSET_NOT_FOUND', 'Image asset not found.');
    }

    if (scope === 'preview') {
      if (!uid || !uuidSchema.safeParse(uid).success) {
        throw new AppError(403, 'FORBIDDEN', 'Invalid preview user context.');
      }
      const user = await prisma.user.findUnique({
        where: { id: uid },
        select: { id: true, role: true, isActive: true, deletedAt: true },
      });
      if (!user || !user.isActive || user.deletedAt !== null) {
        throw new AppError(403, 'FORBIDDEN', 'User is not active.');
      }
      if (asset.uploadedById !== user.id && user.role !== UserRole.SUPER_ADMIN) {
        throw new AppError(403, 'FORBIDDEN', 'Not authorized to preview this image asset.');
      }
    } else if (scope === 'page') {
      if (!pageId || !uuidSchema.safeParse(pageId).success || !uid || !uuidSchema.safeParse(uid).success) {
        throw new AppError(403, 'FORBIDDEN', 'Invalid page image access context.');
      }
      const [user, page] = await Promise.all([
        prisma.user.findUnique({
          where: { id: uid },
          select: { id: true, role: true, isActive: true, deletedAt: true },
        }),
        prisma.page.findUnique({
          where: { id: pageId },
          select: { id: true, ownerId: true },
        }),
      ]);

      if (!user || !user.isActive || user.deletedAt !== null || !page) {
        throw new AppError(403, 'FORBIDDEN', 'Access to this image is denied.');
      }

      const effectiveRole = await resolveEffectivePageRole(
        page.id,
        page.ownerId,
        user.id,
        user.role
      );
      if (!effectiveRole) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to view this page image.');
      }

      const referenced = await pageHasActiveImageAsset(page.id, asset.id);
      if (!referenced) {
        throw new AppError(404, 'ASSET_NOT_FOUND', 'Image is no longer active on this page.');
      }
    } else {
      // scope === 'public'
      if (!slug) {
        throw new AppError(403, 'FORBIDDEN', 'Missing public page slug.');
      }
      const page = await prisma.page.findUnique({
        where: { publicSlug: slug },
        select: { id: true, isPublished: true },
      });
      if (!page || !page.isPublished) {
        throw new AppError(404, 'PAGE_NOT_FOUND', 'Public page is not available.');
      }
      const referenced = await pageHasActiveImageAsset(page.id, asset.id);
      if (!referenced) {
        throw new AppError(404, 'ASSET_NOT_FOUND', 'Image is no longer active on this public page.');
      }
    }

    const { buffer, contentType } = await fetchImageFromStorage(asset);

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Cache-Control',
      scope === 'public' ? 'public, max-age=3600' : 'private, max-age=300'
    );
    return res.status(200).send(buffer);
  } catch (err) {
    return next(err);
  }
}
