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
import { useToast } from '../contexts/ToastContext';
import { ApiError, pagesApi } from '../lib/api';
import {
  canDeletePage,
  canEditPage,
  formatRelativeDate,
  getRoleBadge,
} from '../lib/permissions';
import type { PageDetail } from '../types/api';
import type { WorkspaceOutletContext } from '../components/WorkspaceLayout';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Modal } from '../components/ui/Modal';
import { Skeleton } from '../components/ui/EmptyState';

export default function PageWorkspacePage() {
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
      if (err instanceof ApiError) {
        setError({ status: err.status, message: err.message });
      } else {
        setError({ status: 500, message: 'Failed to load page.' });
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!page || !renameTitle.trim()) return;

    setRenaming(true);
    try {
      const res = await pagesApi.update(page.id, { title: renameTitle.trim() });
      setPage((prev) => (prev ? { ...prev, title: res.data.title, updatedAt: res.data.updatedAt } : prev));
      toast('success', 'Page renamed');
      setRenameOpen(false);
      await refreshSidebar();
    } catch (err) {
      toast('error', 'Failed to rename page', err instanceof ApiError ? err.message : undefined);
    } finally {
      setRenaming(false);
    }
  }

  async function handleDelete() {
    if (!page) return;
    setDeleting(true);
    try {
      await pagesApi.remove(page.id);
      toast('success', 'Page deleted');
      await refreshSidebar();
      navigate('/', { replace: true });
    } catch (err) {
      toast('error', 'Failed to delete page', err instanceof ApiError ? err.message : undefined);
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
          {error?.status === 403 ? 'Access Denied' : 'Page Unavailable'}
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          {error?.message ?? 'This page could not be found.'}
        </p>
        <div className="mt-6">
          <Link to="/">
            <Button variant="secondary">
              <ArrowLeft className="h-4 w-4" />
              Back to Workspace
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const roleBadge = getRoleBadge(page.myRole);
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
          Workspace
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
              Rename
            </Button>
          )}

          {/* Prepared placeholders for Phase 6B/6C */}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled
            title="Sharing & Publish controls will be enabled in Phase 6C"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share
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
              Delete
            </Button>
          )}
        </div>
      </div>

      {/* Document Header */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-8 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={roleBadge.tone}>{roleBadge.label}</Badge>
          {page.isPublished ? (
            <Badge tone="emerald">
              <Globe className="h-3 w-3" />
              Published
            </Badge>
          ) : (
            <Badge tone="neutral">
              <Lock className="h-3 w-3" />
              Private
            </Badge>
          )}
          <span className="text-xs text-slate-400">
            Owner: {page.owner?.username ?? 'Unknown'} · Updated {formatRelativeDate(page.updatedAt)}
          </span>
        </div>

        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">{page.title}</h1>

        {/* Block Editor Canvas Placeholder (Phase 6B) */}
        <div className="mt-8 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Blocks className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-sm font-semibold text-slate-900">
            Block Editor Canvas (Phase 6B)
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
            This page currently has{' '}
            <strong className="text-slate-700">{page.blocks.length}</strong> top-level block(s).
            Interactive block creation, 6 block types, nested toggles, ordering, move, trash, and
            revision history will be mounted here in Phase 6B.
          </p>
          {!editable && (
            <p className="mt-3 text-xs font-medium text-slate-400">
              You have read-only Viewer access on this page.
            </p>
          )}
        </div>
      </div>

      {/* Rename Modal */}
      <Modal open={renameOpen} onClose={() => setRenameOpen(false)} title="Rename page">
        <form onSubmit={handleRename} className="space-y-4">
          <div>
            <label htmlFor="page-rename" className="block text-sm font-medium text-slate-700">
              Page title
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
              Cancel
            </Button>
            <Button type="submit" isLoading={renaming} disabled={!renameTitle.trim()}>
              Save changes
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
        title="Delete page?"
        description={`Are you sure you want to permanently delete "${page.title}"? This action cannot be undone.`}
        confirmLabel="Delete page"
      />
    </div>
  );
}
