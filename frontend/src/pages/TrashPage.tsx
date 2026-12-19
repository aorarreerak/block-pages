import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, RotateCcw, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../contexts/ToastContext';
import { translateApiError } from '../i18n/errorTranslator';
import { blocksApi, pagesApi } from '../lib/api';
import { canEditPage, formatLocalizedDate } from '../lib/permissions';
import type { PageSummary, TrashBlock } from '../types/api';
import { getBlockPreviewText } from '../components/editor/PageTrashModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState, Skeleton } from '../components/ui/EmptyState';

export default function TrashPage() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();

  const [editablePages, setEditablePages] = useState<PageSummary[]>([]);
  const [selectedPageId, setSelectedPageId] = useState('');
  const [loadingPages, setLoadingPages] = useState(true);

  const [items, setItems] = useState<TrashBlock[]>([]);
  const [loadingTrash, setLoadingTrash] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoadingPages(true);
    pagesApi
      .list({ limit: 100, page: 1, scope: 'all' })
      .then((res) => {
        const editable = res.data.filter((p) => canEditPage(p.myRole));
        setEditablePages(editable);
        if (editable.length > 0) {
          setSelectedPageId(editable[0].id);
        }
      })
      .catch((err) => setError(translateApiError(err, t)))
      .finally(() => setLoadingPages(false));
  }, [t]);

  const loadTrash = useCallback(async () => {
    if (!selectedPageId) {
      setItems([]);
      return;
    }
    setLoadingTrash(true);
    setError(null);
    try {
      const res = await blocksApi.listTrash(selectedPageId);
      setItems(res.data);
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setLoadingTrash(false);
    }
  }, [selectedPageId, t]);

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
      await loadTrash();
    } catch (err) {
      const msg = translateApiError(err, t);
      setError(msg);
      toast('error', t('adminUsers.toasts.actionFailed'), msg);
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          {t('editor.trash.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-500">{t('editor.trash.subtitle')}</p>
      </div>

      {loadingPages ? (
        <Skeleton className="h-12 w-full max-w-md" />
      ) : editablePages.length === 0 ? (
        <EmptyState
          icon={<Trash2 className="h-5 w-5" />}
          title={t('editor.trash.emptyTitle')}
          description={t('editor.trash.noEditablePages')}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <div className="w-full sm:w-80">
              <label htmlFor="trash-page-select" className="block text-xs font-medium text-slate-700">
                {t('editor.trash.selectPageLabel')}
              </label>
              <select
                id="trash-page-select"
                value={selectedPageId}
                onChange={(e) => setSelectedPageId(e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {editablePages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            {selectedPageId && (
              <Link to={`/pages/${selectedPageId}`}>
                <Button type="button" variant="secondary" size="md">
                  <ExternalLink className="h-3.5 w-3.5" />
                  {t('sidebar.workspace')}
                </Button>
              </Link>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          {loadingTrash ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Trash2 className="h-5 w-5" />}
              title={t('editor.trash.emptyTitle')}
              description={t('editor.trash.emptyDesc')}
            />
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between"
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
                    <p className="mt-1.5 truncate text-sm font-semibold text-slate-900">
                      {getBlockPreviewText(item)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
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
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
