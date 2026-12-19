import { useState } from 'react';
import { AlertTriangle, Check, Copy, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface ConflictState {
  blockId: string;
  expectedVersion: number;
  currentVersion: number;
  unsavedDraft: Record<string, unknown>;
}

export function ConflictModal({
  conflict,
  onReloadLatest,
  onClose,
}: {
  conflict: ConflictState | null;
  onReloadLatest: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [reloading, setReloading] = useState(false);

  if (!conflict) return null;

  const draftText = JSON.stringify(conflict.unsavedDraft, null, 2);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(draftText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  async function handleReload() {
    setReloading(true);
    try {
      await onReloadLatest();
      onClose();
    } finally {
      setReloading(false);
    }
  }

  return (
    <Modal open={Boolean(conflict)} onClose={onClose} title={t('editor.conflict.title')}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p className="leading-relaxed">
            {t('editor.conflict.description', {
              expected: conflict.expectedVersion,
              current: conflict.currentVersion,
            })}
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              {t('editor.conflict.yourDraftLabel')}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? t('editor.conflict.copiedDraft') : t('editor.conflict.copyDraft')}
            </button>
          </div>
          <pre className="mt-1.5 max-h-40 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            {draftText}
          </pre>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="button" onClick={handleReload} isLoading={reloading}>
            <RefreshCw className="h-3.5 w-3.5" />
            {t('editor.conflict.reloadLatest')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
