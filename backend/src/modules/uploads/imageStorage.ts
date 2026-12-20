import crypto from 'crypto';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../../config/env';
import { AppError } from '../../utils/appError';

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const PLACEHOLDER_VALUES = new Set(['', 'your_cloud_name', 'your_api_key', 'your_api_secret']);

export interface UploadedImageResult {
  publicId: string;
  url: string;
}

/**
 * Inspects actual binary magic bytes to detect real image format.
 * Returns null if the buffer is not a genuine JPEG, PNG, or WebP image.
 */
export function detectImageMimeFromMagicBytes(buffer: Buffer): AllowedImageMime | null {
  if (buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export function isCloudinaryConfigured(): boolean {
  const cloudName = env.CLOUDINARY_CLOUD_NAME?.trim() ?? '';
  const apiKey = env.CLOUDINARY_API_KEY?.trim() ?? '';
  const apiSecret = env.CLOUDINARY_API_SECRET?.trim() ?? '';

  return (
    !PLACEHOLDER_VALUES.has(cloudName) &&
    !PLACEHOLDER_VALUES.has(apiKey) &&
    !PLACEHOLDER_VALUES.has(apiSecret)
  );
}

function extensionForMime(mime: AllowedImageMime): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
  }
}

export async function uploadImageToStorage(
  buffer: Buffer,
  mimeType: AllowedImageMime
): Promise<UploadedImageResult> {
  // Deterministic mock provider strictly for automated tests
  if (env.NODE_ENV === 'test') {
    const id = crypto.randomBytes(12).toString('hex');
    const ext = extensionForMime(mimeType);
    return {
      publicId: `block-pages-test/${id}`,
      url: `https://res.cloudinary.com/mock-cloud/image/upload/block-pages-test/${id}.${ext}`,
    };
  }

  if (!isCloudinaryConfigured()) {
    throw new AppError(
      503,
      'STORAGE_NOT_CONFIGURED',
      'Cloudinary credentials are not configured on the server.'
    );
  }

  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });

  return new Promise<UploadedImageResult>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'block-pages',
        resource_type: 'image',
        type: 'authenticated',
        format: extensionForMime(mimeType),
      },
      (error, result) => {
        if (error || !result) {
          return reject(
            new AppError(502, 'IMAGE_UPLOAD_FAILED', 'Failed to upload image to Cloudinary.')
          );
        }
        // Strip the delivery signature so the stored canonical URL cannot be accessed directly without authorization
        const unsignedCanonicalUrl = result.secure_url.replace(/\/s--[^/]+--\//, '/');
        return resolve({
          publicId: result.public_id,
          url: unsignedCanonicalUrl,
        });
      }
    );

    stream.end(buffer);
  });
}

const TEST_STUB_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

export async function fetchImageFromStorage(asset: {
  publicId: string;
  url: string;
  mimeType: string;
}): Promise<{ buffer: Buffer; contentType: string }> {
  if (env.NODE_ENV === 'test') {
    return { buffer: TEST_STUB_PNG, contentType: asset.mimeType || 'image/png' };
  }

  if (!isCloudinaryConfigured()) {
    throw new AppError(
      503,
      'STORAGE_NOT_CONFIGURED',
      'Cloudinary credentials are not configured on the server.'
    );
  }

  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });

  const isAuthenticatedAsset = asset.url.includes('/image/authenticated/');
  let targetUrl = asset.url;

  if (isAuthenticatedAsset) {
    const ext =
      asset.mimeType === 'image/jpeg'
        ? 'jpg'
        : asset.mimeType === 'image/webp'
          ? 'webp'
          : 'png';
    const versionMatch = asset.url.match(/\/v(\d+)\//);
    targetUrl = cloudinary.url(asset.publicId, {
      resource_type: 'image',
      type: 'authenticated',
      format: ext,
      sign_url: true,
      secure: true,
      ...(versionMatch ? { version: versionMatch[1] } : {}),
    });
  }

  const upstream = await fetch(targetUrl);
  if (!upstream.ok) {
    throw new AppError(502, 'IMAGE_FETCH_FAILED', 'Failed to retrieve image from storage.');
  }

  const arrayBuffer = await upstream.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType: upstream.headers.get('content-type') || asset.mimeType || 'application/octet-stream',
  };
}
