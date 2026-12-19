import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Blocks,
  Globe,
  Lock,
  Pencil,
  Radio,
  Share2,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { translateApiError } from '../i18n/errorTranslator';
import { ApiError, blocksApi, pagesApi } from '../lib/api';
import {
  canDeletePage,
  canEditPage,
  formatLocalizedDate,
  getRoleBadgeTone,
} from '../lib/permissions';
import { subscribePageEvents } from '../lib/sse';
import type { BlockTreeNode, BlockType, PageDetail } from '../types/api';
import type { WorkspaceOutletContext } from '../components/WorkspaceLayout';
import { BlockItem } from '../components/editor/BlockItem';
import { BlockTypeMenu } from '../components/editor/BlockTypeMenu';
import { ConflictModal, type ConflictState } from '../components/editor/ConflictModal';
import { ImageUploadModal } from '../components/editor/ImageUploadModal';
import { MoveBlockModal } from '../components/editor/MoveBlockModal';
import { PageTrashModal } from '../components/editor/PageTrashModal';
import { RevisionHistoryModal } from '../components/editor/RevisionHistoryModal';
import { SharePublishModal } from '../components/editor/SharePublishModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, Skeleton } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';

interface PendingImageInsert {
  parentId: string | null;
  afterBlockId?: string | null;
  position?: 'top' | 'bottom';
}

function defaultDataForBlockType(type: Exclude<BlockType, 'IMAGE'>): Record<string, unknown> {
  switch (type) {
    case 'HEADING':
      return { level: 2, text: 'New Heading' };
    case 'TEXT':
      return { text: '' };
    case 'POST':
      return { title: 'New Post', body: '', tags: [] };
    case 'CHECKLIST':
      return { items: [{ text: 'First task', done: false }] };
    case 'TOGGLE':
      return { title: 'Toggle section', collapsed: false };
  }
}

function findBlockById(nodes: BlockTreeNode[], id: string): BlockTreeNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findBlockById(node.children, id);
    if (found) return found;
  }
  return null;
}

export default function PageWorkspacePage() {
  const { t, i18n } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const { refreshSidebar } = useOutletContext<WorkspaceOutletContext>();

  const [page, setPage] = useState<PageDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [reloadEpoch, setReloadEpoch] = useState(0);
  const [sseConnected, setSseConnected] = useState(false);
  const [highlightedBlockId, setHighlightedBlockId] = useState<string | null>(null);

  // Page rename, share & delete
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameTitle, setRenameTitle] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [deletePageOpen, setDeletePageOpen] = useState(false);
  const [deletingPage, setDeletingPage] = useState(false);

  // Block editor modals & state
  const [pendingImageInsert, setPendingImageInsert] = useState<PendingImageInsert | null>(null);
  const [moveTarget, setMoveTarget] = useState<BlockTreeNode | null>(null);
  const [historyTarget, setHistoryTarget] = useState<BlockTreeNode | null>(null);
  const [deleteBlockTarget, setDeleteBlockTarget] = useState<BlockTreeNode | null>(null);
  const [deletingBlock, setDeletingBlock] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);

  const loadPage = useCallback(
    async (silent = false) => {
      if (!id) return;
      if (!silent) setLoading(true);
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
        if (!silent) setLoading(false);
      }
    },
    [id, t]
  );

  useEffect(() => {
    void loadPage(false);
  }, [loadPage]);

  // Scroll & highlight target block when arriving from Global Search (?block=...)
  useEffect(() => {
    const targetBlockId = searchParams.get('block');
    if (!targetBlockId || !page) return;

    setHighlightedBlockId(targetBlockId);
    const scrollTimer = window.setTimeout(() => {
      const el = document.querySelector(`[data-block-id="${targetBlockId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);

    const clearTimer = window.setTimeout(() => {
      setHighlightedBlockId((prev) => (prev === targetBlockId ? null : prev));
    }, 3500);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [searchParams, page?.id]);

  // Real-time SSE subscription (strictly via Authorization Bearer header)
  useEffect(() => {
    if (!id || !page || error) return;

    const unsubscribe = subscribePageEvents({
      pageId: id,
      onConnectionChange: setSseConnected,
      onEvent: ({ event, data }) => {
        if (event === 'connected') return;

        const actorId = typeof data.actorId === 'string' ? data.actorId : null;
        const actorUsername = typeof data.actorUsername === 'string' ? data.actorUsername : null;
        if (actorId && actorId !== user?.id && actorUsername) {
          toast('info', t('realtime.updatedByOther', { username: actorUsername }));
        }

        if (event === 'page:updated') {
          void refreshSidebar();
        }
        void loadPage(true);
      },
      onAccessRevoked: (reason) => {
        if (reason === 'USER_DEACTIVATED' || reason === 'USER_DELETED') {
          toast('error', t('realtime.accessRevokedTitle'), translateApiError(null, t));
          logout();
          navigate('/login', { replace: true });
          return;
        }
        toast('error', t('realtime.accessRevokedTitle'), t('realtime.accessRevokedDesc'));
        void refreshSidebar();
        navigate('/', { replace: true });
      },
      onSessionExpired: () => {
        toast('error', t('realtime.sessionExpiredTitle'), t('realtime.sessionExpiredDesc'));
        logout();
        navigate('/login', { replace: true });
      },
    });

    return unsubscribe;
  }, [id, page?.id, Boolean(error), user?.id, loadPage, refreshSidebar, logout, navigate, toast, t]);

  function handleVersionConflict(
    err: unknown,
    blockId: string,
    expectedVersion: number,
    unsavedDraft: Record<string, unknown>
  ): boolean {
    if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') {
      const currentVersion = Number(
        (err.details as { currentVersion?: number } | undefined)?.currentVersion ??
          expectedVersion + 1
      );
      setConflict({
        blockId,
        expectedVersion,
        currentVersion,
        unsavedDraft,
      });
      return true;
    }
    return false;
  }

  async function handleRenamePage(e: React.FormEvent) {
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

  async function handleDeletePage() {
    if (!page) return;
    setDeletingPage(true);
    try {
      await pagesApi.remove(page.id);
      toast('success', t('workspace.toasts.pageDeleted'));
      await refreshSidebar();
      navigate('/', { replace: true });
    } catch (err) {
      toast('error', t('workspace.toasts.pageDeleteFailed'), translateApiError(err, t));
    } finally {
      setDeletingPage(false);
    }
  }

  async function handleCreateBlock(
    type: BlockType,
    options: { parentId: string | null; afterBlockId?: string | null; position?: 'top' | 'bottom' }
  ) {
    if (!page) return;

    if (type === 'IMAGE') {
      setPendingImageInsert(options);
      return;
    }

    try {
      await blocksApi.create(page.id, {
        type,
        data: defaultDataForBlockType(type),
        parentId: options.parentId,
        afterBlockId: options.afterBlockId,
        position: options.position,
      });
      await loadPage(true);
    } catch (err) {
      toast('error', t('adminUsers.toasts.actionFailed'), translateApiError(err, t));
    }
  }

  async function handleConfirmImageBlock(data: {
    assetId: string;
    url: string;
    alt: string;
    caption: string;
  }) {
    if (!page || !pendingImageInsert) return;
    await blocksApi.create(page.id, {
      type: 'IMAGE',
      data,
      parentId: pendingImageInsert.parentId,
      afterBlockId: pendingImageInsert.afterBlockId,
      position: pendingImageInsert.position,
    });
    await loadPage(true);
  }

  async function handleUpdateBlock(block: BlockTreeNode, nextData: Record<string, unknown>) {
    try {
      await blocksApi.update(block.id, {
        data: nextData,
        version: block.version,
      });
      await loadPage(true);
    } catch (err) {
      if (handleVersionConflict(err, block.id, block.version, nextData)) {
        throw err;
      }
      toast('error', t('editor.saveFailed'), translateApiError(err, t));
      throw err;
    }
  }

  async function handleMoveBlockQuick(
    block: BlockTreeNode,
    options: {
      targetParentId: string | null;
      afterBlockId?: string | null;
      beforeBlockId?: string | null;
      position?: 'top' | 'bottom';
    }
  ) {
    try {
      await blocksApi.move(block.id, {
        targetParentId: options.targetParentId,
        afterBlockId: options.afterBlockId,
        beforeBlockId: options.beforeBlockId,
        position: options.position,
        version: block.version,
      });
      await loadPage(true);
    } catch (err) {
      if (handleVersionConflict(err, block.id, block.version, block.data)) return;
      toast('error', t('adminUsers.toasts.actionFailed'), translateApiError(err, t));
    }
  }

  async function handleDropOnBlock(
    sourceBlockId: string,
    targetBlock: BlockTreeNode,
    mode: 'after' | 'inside'
  ) {
    if (!page) return;
    const sourceBlock = findBlockById(page.blocks, sourceBlockId);
    if (!sourceBlock || sourceBlock.id === targetBlock.id) return;

    if (mode === 'inside' && targetBlock.type === 'TOGGLE') {
      await handleMoveBlockQuick(sourceBlock, {
        targetParentId: targetBlock.id,
        position: 'bottom',
      });
      return;
    }

    await handleMoveBlockQuick(sourceBlock, {
      targetParentId: targetBlock.parentId,
      afterBlockId: targetBlock.id,
    });
  }

  async function handleConfirmDeleteBlock() {
    if (!deleteBlockTarget) return;
    setDeletingBlock(true);
    try {
      await blocksApi.remove(deleteBlockTarget.id, deleteBlockTarget.version);
      toast('success', t('editor.deleteBlock'));
      setDeleteBlockTarget(null);
      await loadPage(true);
    } catch (err) {
      if (
        handleVersionConflict(
          err,
          deleteBlockTarget.id,
          deleteBlockTarget.version,
          deleteBlockTarget.data
        )
      ) {
        setDeleteBlockTarget(null);
        return;
      }
      toast('error', t('adminUsers.toasts.deleteFailed'), translateApiError(err, t));
    } finally {
      setDeletingBlock(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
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
    <div className="mx-auto max-w-4xl space-y-6 pb-16">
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
            <>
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

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setTrashOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('editor.trash.title')}
              </Button>
            </>
          )}

          {deletable && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShareOpen(true)}
            >
              <Share2 className="h-3.5 w-3.5" />
              {t('pageView.share')}
            </Button>
          )}

          {deletable && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDeletePageOpen(true)}
              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('common.delete')}
            </Button>
          )}
        </div>
      </div>

      {/* Document Surface */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-8 shadow-2xs">
        {/* Document Metadata */}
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
          <Badge tone={sseConnected ? 'emerald' : 'neutral'}>
            <Radio className={`h-3 w-3 ${sseConnected ? 'animate-pulse' : ''}`} />
            {sseConnected ? t('realtime.live') : t('realtime.connecting')}
          </Badge>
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

        {!editable && (
          <p className="mt-2 text-xs font-medium text-slate-400">{t('pageView.viewerNotice')}</p>
        )}

        {/* Top Add Block Bar */}
        {editable && (
          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
            <BlockTypeMenu
              label={t('editor.addBlockTop')}
              onSelect={(type) => void handleCreateBlock(type, { parentId: null, position: 'top' })}
            />
          </div>
        )}

        {/* Block Tree Canvas */}
        <div className="mt-5 space-y-3">
          {page.blocks.length === 0 ? (
            <EmptyState
              icon={<Blocks className="h-5 w-5" />}
              title={t('editor.emptyTitle')}
              description={editable ? t('editor.emptyDesc') : t('editor.emptyViewerDesc')}
              action={
                editable ? (
                  <BlockTypeMenu
                    label={t('editor.addBlock')}
                    onSelect={(type) =>
                      void handleCreateBlock(type, { parentId: null, position: 'bottom' })
                    }
                  />
                ) : undefined
              }
            />
          ) : (
            <>
              {page.blocks.map((block, idx) => (
                <BlockItem
                  key={`${block.id}-${reloadEpoch}`}
                  block={block}
                  siblings={page.blocks}
                  index={idx}
                  toggleDepth={0}
                  editable={editable}
                  highlightedBlockId={highlightedBlockId}
                  draggedBlockId={draggedBlockId}
                  onDragStartBlock={setDraggedBlockId}
                  onDropOnBlock={handleDropOnBlock}
                  onCreateBlock={(type, opts) => void handleCreateBlock(type, opts)}
                  onUpdateBlock={handleUpdateBlock}
                  onMoveBlockQuick={handleMoveBlockQuick}
                  onOpenMoveModal={setMoveTarget}
                  onOpenHistoryModal={setHistoryTarget}
                  onRequestDelete={setDeleteBlockTarget}
                />
              ))}

              {editable && (
                <div className="pt-2">
                  <BlockTypeMenu
                    label={t('editor.addBlock')}
                    onSelect={(type) =>
                      void handleCreateBlock(type, { parentId: null, position: 'bottom' })
                    }
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Modals */}
      <ImageUploadModal
        open={Boolean(pendingImageInsert)}
        pageId={page.id}
        onClose={() => setPendingImageInsert(null)}
        onConfirm={handleConfirmImageBlock}
      />

      <MoveBlockModal
        block={moveTarget}
        currentPageId={page.id}
        onClose={() => setMoveTarget(null)}
        onMoved={async () => {
          toast('success', t('editor.move.movedToast'));
          await loadPage(true);
        }}
        onConflict={(err) => {
          if (moveTarget) {
            handleVersionConflict(err, moveTarget.id, moveTarget.version, moveTarget.data);
          }
        }}
      />

      <RevisionHistoryModal block={historyTarget} onClose={() => setHistoryTarget(null)} />

      <PageTrashModal
        open={trashOpen}
        pageId={page.id}
        onClose={() => setTrashOpen(false)}
        onRestored={() => loadPage(true)}
      />

      <ConflictModal
        conflict={conflict}
        onReloadLatest={async () => {
          await loadPage(true);
          setReloadEpoch((n) => n + 1);
        }}
        onClose={() => setConflict(null)}
      />

      {deletable && (
        <SharePublishModal
          open={shareOpen}
          page={page}
          onClose={() => setShareOpen(false)}
          onPageUpdated={async () => {
            await Promise.all([loadPage(true), refreshSidebar()]);
          }}
        />
      )}

      {/* Delete Block Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteBlockTarget)}
        onClose={() => setDeleteBlockTarget(null)}
        onConfirm={handleConfirmDeleteBlock}
        isLoading={deletingBlock}
        title={t('editor.deleteBlockTitle')}
        description={t('editor.deleteBlockDesc')}
        confirmLabel={t('editor.deleteBlockConfirm')}
      />

      {/* Rename Page Modal */}
      <Modal
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        title={t('workspace.renameModalTitle')}
      >
        <form onSubmit={handleRenamePage} className="space-y-4">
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

      {/* Delete Page Confirmation */}
      <ConfirmDialog
        open={deletePageOpen}
        onClose={() => setDeletePageOpen(false)}
        onConfirm={handleDeletePage}
        isLoading={deletingPage}
        title={t('workspace.deleteDialogTitle')}
        description={t('pageView.deleteDialogDesc', { title: page.title })}
        confirmLabel={t('workspace.deleteConfirm')}
      />
    </div>
  );
}
