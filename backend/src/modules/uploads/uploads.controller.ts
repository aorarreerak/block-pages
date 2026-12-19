import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { resolveEffectivePageRole } from '../../middlewares/pagePermission.middleware';
import { sendSuccess } from '../../utils/apiResponse';
import { AppError } from '../../utils/appError';
import {
  AllowedImageMime,
  detectImageMimeFromMagicBytes,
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

    return sendSuccess(res, asset, 201);
  } catch (err) {
    return next(err);
  }
}
