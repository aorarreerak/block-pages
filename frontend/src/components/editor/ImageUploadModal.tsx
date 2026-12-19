import { useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertCircle, Image as ImageIcon, Loader2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translateApiError } from '../../i18n/errorTranslator';
import { uploadsApi } from '../../lib/api';
import type { UploadedImageAsset } from '../../types/api';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface ImageUploadModalProps {
  open: boolean;
  pageId: string;
  onClose: () => void;
  onConfirm: (data: { assetId: string; url: string; alt: string; caption: string }) => Promise<void>;
}

export function ImageUploadModal({ open, pageId, onClose, onConfirm }: ImageUploadModalProps) {
  const { t } = useTranslation();
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [asset, setAsset] = useState<UploadedImageAsset | null>(null);
  const [alt, setAlt] = useState('');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);

  function resetAndClose() {
    setAsset(null);
    setAlt('');
    setCaption('');
    setError(null);
    onClose();
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setError(t('errors.INVALID_FILE_TYPE'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError(t('errors.FILE_TOO_LARGE'));
      return;
    }

    setUploading(true);
    try {
      const res = await uploadsApi.uploadImage(pageId, file);
      setAsset(res.data);
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!asset) {
      setError(t('editor.fields.uploadFirstHint'));
      return;
    }
    setSubmitting(true);
    try {
      await onConfirm({
        assetId: asset.id,
        url: asset.url,
        alt: alt.trim(),
        caption: caption.trim(),
      });
      resetAndClose();
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title={t('editor.blockTypes.IMAGE')}
      description={t('editor.blockTypes.IMAGE_desc')}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center transition-colors hover:border-indigo-300 hover:bg-indigo-50/30">
            {uploading ? (
              <div className="flex items-center gap-2 text-xs font-medium text-indigo-600">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t('editor.fields.uploadingImage')}</span>
              </div>
            ) : asset ? (
              <div className="w-full space-y-2">
                <img
                  src={asset.url}
                  alt={alt || 'Uploaded preview'}
                  className="mx-auto max-h-44 rounded-lg object-contain"
                />
                <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600">
                  <Upload className="h-3.5 w-3.5" />
                  {t('editor.fields.imageUploadButton')}
                </span>
              </div>
            ) : (
              <>
                <ImageIcon className="h-7 w-7 text-slate-400" />
                <span className="mt-2 text-xs font-medium text-slate-700">
                  {t('editor.fields.imageUploadButton')}
                </span>
              </>
            )}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              disabled={uploading}
              className="hidden"
            />
          </label>
        </div>

        <div>
          <label htmlFor="img-alt" className="block text-xs font-medium text-slate-700">
            {t('editor.fields.imageAltLabel')}
          </label>
          <input
            id="img-alt"
            type="text"
            maxLength={255}
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            placeholder={t('editor.fields.imageAltPlaceholder')}
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="img-caption" className="block text-xs font-medium text-slate-700">
            {t('editor.fields.imageCaptionLabel')}
          </label>
          <input
            id="img-caption"
            type="text"
            maxLength={500}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={t('editor.fields.imageCaptionPlaceholder')}
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={resetAndClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={!asset || uploading} isLoading={submitting}>
            {t('editor.fields.createImageBlock')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
