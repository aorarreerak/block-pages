import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translateApiError } from '../../i18n/errorTranslator';
import { blocksApi, pagesApi } from '../../lib/api';
import { canEditPage } from '../../lib/permissions';
import type { BlockTreeNode, PageSummary } from '../../types/api';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface ToggleOption {
  id: string;
  label: string;
}

function collectExcludedIds(node: BlockTreeNode, out = new Set<string>()): Set<string> {
  out.add(node.id);
  for (const child of node.children) {
    collectExcludedIds(child, out);
  }
  return out;
}

function collectToggleOptions(
  nodes: BlockTreeNode[],
  excluded: Set<string>,
  depth = 0
): ToggleOption[] {
  const options: ToggleOption[] = [];
  for (const node of nodes) {
    if (excluded.has(node.id)) continue;
    if (node.type === 'TOGGLE') {
      const prefix = depth > 0 ? `${'— '.repeat(depth)}` : '';
      options.push({
        id: node.id,
        label: `${prefix}${String(node.data.title || 'Toggle')} (L${depth + 1})`,
      });
      options.push(...collectToggleOptions(node.children, excluded, depth + 1));
    }
  }
  return options;
}

export function MoveBlockModal({
  block,
  currentPageId,
  onClose,
  onMoved,
  onConflict,
}: {
  block: BlockTreeNode | null;
  currentPageId: string;
  onClose: () => void;
  onMoved: () => Promise<void>;
  onConflict: (err: unknown) => void;
}) {
  const { t } = useTranslation();
  const [editablePages, setEditablePages] = useState<PageSummary[]>([]);
  const [targetPageId, setTargetPageId] = useState(currentPageId);
  const [targetPageBlocks, setTargetPageBlocks] = useState<BlockTreeNode[]>([]);
  const [targetParentId, setTargetParentId] = useState<string>('');
  const [position, setPosition] = useState<'top' | 'bottom'>('bottom');
  const [loadingTargets, setLoadingTargets] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!block) return;
    setTargetPageId(currentPageId);
    setTargetParentId(block.parentId ?? '');
    setPosition('bottom');
    setError(null);

    pagesApi
      .list({ limit: 100, page: 1, scope: 'all' })
      .then((res) => setEditablePages(res.data.filter((p) => canEditPage(p.myRole))))
      .catch(() => {});
  }, [block, currentPageId]);

  useEffect(() => {
    if (!block || !targetPageId) return;
    setLoadingTargets(true);
    pagesApi
      .getById(targetPageId)
      .then((res) => {
        setTargetPageBlocks(res.data.blocks);
        if (targetPageId !== block.pageId) {
          setTargetParentId('');
        }
      })
      .catch(() => setTargetPageBlocks([]))
      .finally(() => setLoadingTargets(false));
  }, [block, targetPageId]);

  const excludedIds = useMemo(
    () => (block ? collectExcludedIds(block) : new Set<string>()),
    [block]
  );

  const toggleOptions = useMemo(
    () => collectToggleOptions(targetPageBlocks, excludedIds),
    [targetPageBlocks, excludedIds]
  );

  if (!block) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!block) return;
    setError(null);
    setSubmitting(true);
    try {
      await blocksApi.move(block.id, {
        targetPageId,
        targetParentId: targetParentId ? targetParentId : null,
        position,
        version: block.version,
      });
      await onMoved();
      onClose();
    } catch (err) {
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code?: string }).code === 'VERSION_CONFLICT'
      ) {
        onClose();
        onConflict(err);
        return;
      }
      setError(translateApiError(err, t));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(block)}
      onClose={onClose}
      title={t('editor.move.title')}
      description={t('editor.move.description')}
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
          <label htmlFor="move-page" className="block text-xs font-medium text-slate-700">
            {t('editor.move.targetPageLabel')}
          </label>
          <select
            id="move-page"
            value={targetPageId}
            onChange={(e) => setTargetPageId(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            {editablePages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="move-parent" className="block text-xs font-medium text-slate-700">
            {t('editor.move.targetParentLabel')}
          </label>
          <select
            id="move-parent"
            value={targetParentId}
            disabled={loadingTargets}
            onChange={(e) => setTargetParentId(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="">{t('editor.move.pageRoot')}</option>
            {toggleOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="move-pos" className="block text-xs font-medium text-slate-700">
            {t('editor.move.positionLabel')}
          </label>
          <select
            id="move-pos"
            value={position}
            onChange={(e) => setPosition(e.target.value as 'top' | 'bottom')}
            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="top">{t('editor.move.posTop')}</option>
            <option value="bottom">{t('editor.move.posBottom')}</option>
          </select>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" isLoading={submitting}>
            {t('editor.move.moveButton')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
