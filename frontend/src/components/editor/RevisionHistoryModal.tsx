import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, History } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translateApiError } from '../../i18n/errorTranslator';
import { blocksApi } from '../../lib/api';
import type { BlockRevision, BlockTreeNode, PaginationMeta, RevisionAction } from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { EmptyState, Skeleton } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';

function actionTone(action: RevisionAction): 'emerald' | 'indigo' | 'sky' | 'rose' | 'amber' {
  switch (action) {
    case 'CREATE':
      return 'emerald';
    case 'UPDATE':
      return 'indigo';
    case 'MOVE':
      return 'sky';
    case 'DELETE':
      return 'rose';
    case 'RESTORE':
      return 'amber';
  }
}

function formatDateTime(iso: string, lang: string): string {
  return new Date(iso).toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SnapshotBox({
  label,
  snapshot,
}: {
  label: string;
  snapshot: Record<string, unknown> | null;
}) {
  const { t } = useTranslation();
  if (!snapshot) return null;

  if (snapshot.redacted === true) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] italic text-slate-500">
        <span className="font-semibold not-italic text-slate-600">{label}: </span>
        {t('editor.revisions.redacted')}
      </div>
    );
  }

  const displayPayload = snapshot.data ?? snapshot;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <pre className="mt-1 max-h-28 overflow-auto text-[11px] text-slate-700">
        {JSON.stringify(displayPayload, null, 2)}
      </pre>
    </div>
  );
}

export function RevisionHistoryModal({
  block,
  onClose,
}: {
  block: BlockTreeNode | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const [revisions, setRevisions] = useState<BlockRevision[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRevisions = useCallback(async () => {
    if (!block) return;
    setLoading(true);
    setError(null);
    try {
      const res = await blocksApi.listRevisions(block.id, { page, limit: 5 });
      setRevisions(res.data);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [block, page, t]);

  useEffect(() => {
    setPage(1);
  }, [block?.id]);

  useEffect(() => {
    void loadRevisions();
  }, [loadRevisions]);

  if (!block) return null;

  return (
    <Modal
      open={Boolean(block)}
      onClose={onClose}
      title={t('editor.revisions.title')}
      description={t('editor.revisions.subtitle')}
    >
      <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-2.5">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : revisions.length === 0 ? (
          <EmptyState
            icon={<History className="h-5 w-5" />}
            title={t('editor.revisions.emptyTitle')}
            description={t('editor.revisions.emptyDesc')}
          />
        ) : (
          revisions.map((rev) => (
            <div
              key={rev.id}
              className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Badge tone={actionTone(rev.action)}>
                    {t(`editor.revisions.actions.${rev.action}`)}
                  </Badge>
                  <span className="text-xs font-semibold text-slate-700">
                    {t('editor.revisions.version', { version: rev.version })}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {formatDateTime(rev.createdAt, i18n.language)}
                </span>
              </div>

              <p className="text-xs text-slate-600">
                {t('editor.revisions.byUser', { username: rev.editedBy.username })}
              </p>

              <div className="grid gap-2">
                <SnapshotBox label={t('editor.revisions.before')} snapshot={rev.beforeData} />
                <SnapshotBox label={t('editor.revisions.after')} snapshot={rev.afterData} />
              </div>
            </div>
          ))
        )}
      </div>

      {meta.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
          <span>{t('common.pageOf', { page: meta.page, totalPages: meta.totalPages })}</span>
          <div className="flex gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={meta.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              {t('common.prev')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={meta.page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              {t('common.next')}
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
