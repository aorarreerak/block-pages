import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Blocks,
  Globe,
  Lock,
  Pencil,
  Share2,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../contexts/ToastContext';
import { translateApiError } from '../i18n/errorTranslator';
import { ApiError, pagesApi } from '../lib/api';
import {
  canDeletePage,
  canEditPage,
  formatLocalizedDate,
  getRoleBadgeTone,
} from '../lib/permissions';
import type { PageDetail } from '../types/api';
import type { WorkspaceOutletContext } from '../components/WorkspaceLayout';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Modal } from '../components/ui/Modal';
import { Skeleton } from '../components/ui/EmptyState';

export default function PageWorkspacePage() {
  const { t, i18n } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { refreshSidebar } = useOutletContext<WorkspaceOutletContext>();

  const [page, setPage] = useState<PageDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameTitle, setRenameTitle] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadPage = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await pagesApi.getById(id);
      setPage(res.data);
      setRenameTitle(res.data.title);
    } catch (err) {
      setError({
        status: err instanceof ApiError ? err.status : 500,
        message: translateApiError(err, t),
      });
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!page || !renameTitle.trim()) return;

    setRenaming(true);
    try {
      const res = await pagesApi.update(page.id, { title: renameTitle.trim() });
      setPage((prev) =>
        prev ? { ...prev, title: res.data.title, updatedAt: res.data.updatedAt } : prev
      );
      toast('success', t('workspace.toasts.pageRenamed'));
      setRenameOpen(false);
      await refreshSidebar();
    } catch (err) {
      toast('error', t('workspace.toasts.pageRenameFailed'), translateApiError(err, t));
    } finally {
      setRenaming(false);
    }
  }

  async function handleDelete() {
    if (!page) return;
    setDeleting(true);
    try {
      await pagesApi.remove(page.id);
      toast('success', t('workspace.toasts.pageDeleted'));
      await refreshSidebar();
      navigate('/', { replace: true });
    } catch (err) {
      toast('error', t('workspace.toasts.pageDeleteFailed'), translateApiError(err, t));
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !page) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">
          {error?.status === 403 ? t('pageView.accessDenied') : t('pageView.pageUnavailable')}
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          {error?.message ?? t('pageView.notFoundFallback')}
        </p>
        <div className="mt-6">
          <Link to="/">
            <Button variant="secondary">
              <ArrowLeft className="h-4 w-4" />
              {t('common.backToWorkspace')}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const roleTone = getRoleBadgeTone(page.myRole);
  const editable = canEditPage(page.myRole);
  const deletable = canDeletePage(page.myRole);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('sidebar.workspace')}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setRenameTitle(page.title);
                setRenameOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
              {t('pageView.rename')}
            </Button>
          )}

          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled
            title={t('pageView.shareTooltip')}
          >
            <Share2 className="h-3.5 w-3.5" />
            {t('pageView.share')}
          </Button>

          {deletable && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDeleteOpen(true)}
              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('common.delete')}
            </Button>
          )}
        </div>
      </div>

      {/* Document Header */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={roleTone}>{t(`roles.${page.myRole}`)}</Badge>
          {page.isPublished ? (
            <Badge tone="emerald">
              <Globe className="h-3 w-3" />
              {t('status.published')}
            </Badge>
          ) : (
            <Badge tone="neutral">
              <Lock className="h-3 w-3" />
              {t('status.private')}
            </Badge>
          )}
          <span className="text-xs text-slate-400">
            {t('pageView.ownerUpdated', {
              owner: page.owner?.username ?? t('common.unknown'),
              date: formatLocalizedDate(page.updatedAt, i18n.language),
            })}
          </span>
        </div>

        <h1 className="mt-4 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          {page.title}
        </h1>

        {/* Block Editor Canvas Placeholder (Phase 6B) */}
        <div className="mt-8 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 sm:p-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Blocks className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-sm font-semibold text-slate-900">
            {t('pageView.editorPlaceholderTitle')}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-500">
            {t('pageView.editorPlaceholderDesc', { count: page.blocks.length })}
          </p>
          {!editable && (
            <p className="mt-3 text-xs font-medium text-slate-400">
              {t('pageView.viewerNotice')}
            </p>
          )}
        </div>
      </div>

      {/* Rename Modal */}
      <Modal
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        title={t('workspace.renameModalTitle')}
      >
        <form onSubmit={handleRename} className="space-y-4">
          <div>
            <label htmlFor="page-rename" className="block text-sm font-medium text-slate-700">
              {t('workspace.pageTitleLabel')}
            </label>
            <input
              id="page-rename"
              type="text"
              required
              maxLength={255}
              autoFocus
              value={renameTitle}
              onChange={(e) => setRenameTitle(e.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setRenameOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" isLoading={renaming} disabled={!renameTitle.trim()}>
              {t('common.saveChanges')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        isLoading={deleting}
        title={t('workspace.deleteDialogTitle')}
        description={t('pageView.deleteDialogDesc', { title: page.title })}
        confirmLabel={t('workspace.deleteConfirm')}
      />
    </div>
  );
}
