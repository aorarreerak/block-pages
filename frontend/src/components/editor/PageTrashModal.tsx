import { useCallback, useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../contexts/ToastContext';
import { translateApiError } from '../../i18n/errorTranslator';
import { blocksApi } from '../../lib/api';
import { formatLocalizedDate } from '../../lib/permissions';
import type { TrashBlock } from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { EmptyState, Skeleton } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';

export function getBlockPreviewText(block: Pick<TrashBlock, 'type' | 'data'>): string {
  const data = block.data;
  switch (block.type) {
    case 'HEADING':
    case 'TEXT':
      return String(data.text || '(Empty)');
    case 'POST':
      return String(data.title || '(Untitled Post)');
    case 'IMAGE':
      return String(data.caption || data.alt || data.url || 'Image');
    case 'CHECKLIST': {
      const items = Array.isArray(data.items) ? (data.items as Array<{ text?: string }>) : [];
      return items.map((i) => i.text).filter(Boolean).slice(0, 2).join(', ') || 'Checklist';
    }
    case 'TOGGLE':
      return String(data.title || 'Toggle');
  }
}

export function PageTrashModal({
  open,
  pageId,
  onClose,
  onRestored,
}: {
  open: boolean;
  pageId: string;
  onClose: () => void;
  onRestored: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [items, setItems] = useState<TrashBlock[]>([]);
  const [loading, setLoading] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTrash = useCallback(async () => {
    if (!open || !pageId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await blocksApi.listTrash(pageId);
      setItems(res.data);
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [open, pageId, t]);

  useEffect(() => {
    void loadTrash();
  }, [loadTrash]);

  async function handleRestore(item: TrashBlock) {
    setRestoringId(item.id);
    setError(null);
    try {
      const res = await blocksApi.restore(item.id, item.version);
      toast(
        'success',
        t('editor.trash.restoredToast'),
        t('editor.trash.restoredToastDesc', { count: res.data.restoredCount })
      );
      await Promise.all([loadTrash(), onRestored()]);
    } catch (err) {
      const msg = translateApiError(err, t);
      setError(msg);
      toast('error', t('adminUsers.toasts.actionFailed'), msg);
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('editor.trash.pageTrashTitle')}
      description={t('editor.trash.subtitle')}
    >
      <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Trash2 className="h-5 w-5" />}
            title={t('editor.trash.emptyTitle')}
            description={t('editor.trash.emptyDesc')}
          />
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="neutral">{item.type}</Badge>
                  {item.descendantCount > 0 && (
                    <Badge tone="indigo">
                      {t('editor.trash.includesChildren', { count: item.descendantCount })}
                    </Badge>
                  )}
                </div>
                <p className="mt-1.5 truncate text-sm font-medium text-slate-900">
                  {getBlockPreviewText(item)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {t('editor.trash.deletedOn', {
                    date: formatLocalizedDate(item.deletedAt, i18n.language),
                  })}{' '}
                  ·{' '}
                  {t('editor.trash.restorableUntil', {
                    date: formatLocalizedDate(item.restorableUntil, i18n.language),
                  })}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                isLoading={restoringId === item.id}
                onClick={() => void handleRestore(item)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t('editor.trash.restoreButton')}
              </Button>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
