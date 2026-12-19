import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Globe,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { ApiError, pagesApi } from '../lib/api';
import {
  canDeletePage,
  canEditPage,
  formatRelativeDate,
  getRoleBadge,
} from '../lib/permissions';
import type { PageSummary, PaginationMeta } from '../types/api';
import type { WorkspaceOutletContext } from '../components/WorkspaceLayout';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, Skeleton } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';

type ScopeTab = 'all' | 'owned' | 'shared';

export default function WorkspaceHomePage() {
  const { user, isSuperAdmin } = useAuth();
  const { toast } = useToast();
  const { refreshSidebar, openCreatePageModal } = useOutletContext<WorkspaceOutletContext>();

  const [scope, setScope] = useState<ScopeTab>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [pages, setPages] = useState<PageSummary[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 9,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [renameTarget, setRenameTarget] = useState<PageSummary | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<PageSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchPages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pagesApi.list({
        page,
        limit: 9,
        search: debouncedSearch,
        scope,
      });
      setPages(res.data);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load pages.');
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, scope]);

  useEffect(() => {
    void fetchPages();
  }, [fetchPages]);

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget || !renameTitle.trim()) return;

    setRenaming(true);
    try {
      await pagesApi.update(renameTarget.id, { title: renameTitle.trim() });
      toast('success', 'Page renamed');
      setRenameTarget(null);
      await Promise.all([fetchPages(), refreshSidebar()]);
    } catch (err) {
      toast('error', 'Failed to rename page', err instanceof ApiError ? err.message : undefined);
    } finally {
      setRenaming(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;

    setDeleting(true);
    try {
      await pagesApi.remove(deleteTarget.id);
      toast('success', 'Page deleted', `"${deleteTarget.title}" was removed.`);
      setDeleteTarget(null);
      await Promise.all([fetchPages(), refreshSidebar()]);
    } catch (err) {
      toast('error', 'Failed to delete page', err instanceof ApiError ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  }

  const tabs: Array<{ id: ScopeTab; label: string }> = [
    { id: 'all', label: isSuperAdmin ? 'All Workspace Pages' : 'All Accessible' },
    { id: 'owned', label: 'My Pages' },
    { id: 'shared', label: 'Shared with Me' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Welcome back, {user?.username}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isSuperAdmin
              ? 'Manage all workspace pages, permissions, and team accounts.'
              : 'Create, organize, and collaborate on your block pages.'}
          </p>
        </div>
        <Button type="button" onClick={openCreatePageModal}>
          <Plus className="h-4 w-4" />
          New Page
        </Button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl border border-slate-200/80 bg-white p-1 shadow-2xs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setScope(tab.id);
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                scope === tab.id
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter pages by title..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-3"
            >
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      ) : pages.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title={search ? 'No matching pages' : 'No pages here yet'}
          description={
            search
              ? `No pages matched "${search}". Try a different search term.`
              : scope === 'shared'
                ? 'Pages shared with you by teammates will appear here.'
                : 'Create your first block page to start organizing your content.'
          }
          action={
            scope !== 'shared' && !search ? (
              <Button type="button" onClick={openCreatePageModal}>
                <Plus className="h-4 w-4" />
                Create your first page
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pages.map((p) => {
              const roleBadge = getRoleBadge(p.myRole);
              const editable = canEditPage(p.myRole);
              const deletable = canDeletePage(p.myRole);

              return (
                <div
                  key={p.id}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs transition-all hover:border-indigo-200 hover:shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/pages/${p.id}`}
                        className="flex min-w-0 items-center gap-2 text-base font-semibold text-slate-900 group-hover:text-indigo-600"
                      >
                        <FileText className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-indigo-500" />
                        <span className="truncate">{p.title}</span>
                      </Link>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <Badge tone={roleBadge.tone}>{roleBadge.label}</Badge>
                      {p.isPublished ? (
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
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <div className="min-w-0 truncate">
                      <span>by {p.owner?.username ?? 'Unknown'}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>{formatRelativeDate(p.updatedAt)}</span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {editable && (
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTarget(p);
                            setRenameTitle(p.title);
                          }}
                          title="Rename page"
                          aria-label={`Rename ${p.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {deletable && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          title="Delete page"
                          aria-label={`Delete ${p.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200/80 pt-4 text-sm text-slate-500">
              <span>
                Showing page <strong className="text-slate-900">{meta.page}</strong> of{' '}
                <strong className="text-slate-900">{meta.totalPages}</strong> ({meta.total} total)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Rename Modal */}
      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename page"
      >
        <form onSubmit={handleRename} className="space-y-4">
          <div>
            <label htmlFor="rename-title" className="block text-sm font-medium text-slate-700">
              New title
            </label>
            <input
              id="rename-title"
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
            <Button type="button" variant="secondary" onClick={() => setRenameTarget(null)}>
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
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        isLoading={deleting}
        title="Delete page?"
        description={`Are you sure you want to permanently delete "${deleteTarget?.title}"? All blocks and sharing permissions on this page will be removed.`}
        confirmLabel="Delete page"
      />
    </div>
  );
}
