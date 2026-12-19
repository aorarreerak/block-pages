import type { TFunction } from 'i18next';
import { ApiError } from '../lib/api';

/**
 * Translates backend ApiError using its stable error.code without changing the API contract.
 * Falls back to the backend message or a localized generic error if code is unmapped.
 */
export function translateApiError(err: unknown, t: TFunction): string {
  if (err instanceof ApiError) {
    const key = `errors.${err.code}`;
    const translated = t(key, { defaultValue: '' });
    if (translated) {
      return translated;
    }
    return err.message;
  }
  return t('errors.INTERNAL_SERVER_ERROR');
}
