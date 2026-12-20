import { useEffect, useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  FolderInput,
  GripVertical,
  History,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatLocalizedDate } from '../../lib/permissions';
import type { BlockTreeNode, BlockType, ChecklistItem } from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { BlockTypeMenu } from './BlockTypeMenu';

export interface BlockItemCallbacks {
  onCreateBlock: (
    type: BlockType,
    options: { parentId: string | null; afterBlockId?: string | null; position?: 'top' | 'bottom' }
  ) => void;
  onUpdateBlock: (block: BlockTreeNode, nextData: Record<string, unknown>) => Promise<void>;
  onMoveBlockQuick: (
    block: BlockTreeNode,
    options: {
      targetParentId: string | null;
      afterBlockId?: string | null;
      beforeBlockId?: string | null;
      position?: 'top' | 'bottom';
    }
  ) => Promise<void>;
  onOpenMoveModal: (block: BlockTreeNode) => void;
  onOpenHistoryModal: (block: BlockTreeNode) => void;
  onRequestDelete: (block: BlockTreeNode) => void;
}

interface BlockItemProps extends BlockItemCallbacks {
  block: BlockTreeNode;
  siblings: BlockTreeNode[];
  index: number;
  toggleDepth: number; // Number of ancestor toggles above this block (0 at root)
  editable: boolean;
  highlightedBlockId?: string | null;
  draggedBlockId: string | null;
  onDragStartBlock: (blockId: string | null) => void;
  onDropOnBlock: (
    sourceBlockId: string,
    targetBlock: BlockTreeNode,
    mode: 'after' | 'inside'
  ) => Promise<void>;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export function BlockItem({
  block,
  siblings,
  index,
  toggleDepth,
  editable,
  highlightedBlockId,
  draggedBlockId,
  onDragStartBlock,
  onDropOnBlock,
  onCreateBlock,
  onUpdateBlock,
  onMoveBlockQuick,
  onOpenMoveModal,
  onOpenHistoryModal,
  onRequestDelete,
}: BlockItemProps) {
  const { t, i18n } = useTranslation();

  // Local editable draft synced when block.version updates from server,
  // while preserving unsaved local edits if an external SSE refresh arrives!
  const [draft, setDraft] = useState<Record<string, unknown>>(block.data);
  const [dirty, setDirty] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [collapsed, setCollapsed] = useState<boolean>(Boolean(block.data.collapsed));
  const [tagInput, setTagInput] = useState('');
  const [newCheckItem, setNewCheckItem] = useState('');
  const [dragOverMode, setDragOverMode] = useState<'none' | 'after' | 'inside'>('none');

  // Keep version snapshot that the local draft was based on so 409 Conflict still triggers cleanly
  const [baseVersion, setBaseVersion] = useState<number>(block.version);

  useEffect(() => {
    if (!dirty) {
      setDraft(block.data);
      setBaseVersion(block.version);
      if (block.type === 'TOGGLE') {
        setCollapsed(Boolean(block.data.collapsed));
      }
    }
  }, [block.id, block.version, block.data, block.type, dirty]);

  async function commitDraft(overrideData?: Record<string, unknown>) {
    if (!editable) return;
    const payload = overrideData ?? draft;
    setSaveStatus('saving');
    try {
      await onUpdateBlock({ ...block, version: baseVersion }, payload);
      setDirty(false);
      setSaveStatus('saved');
      window.setTimeout(() => setSaveStatus('idle'), 1800);
    } catch {
      setSaveStatus('error');
    }
  }

  function updateField(patch: Record<string, unknown>) {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setSaveStatus('idle');
  }

  const nextToggleDepth = block.type === 'TOGGLE' ? toggleDepth + 1 : toggleDepth;
  const canNestToggleInside = nextToggleDepth < 3;

  // Drag & Drop handlers
  function handleDragStart(e: DragEvent) {
    if (!editable) return;
    e.stopPropagation();
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', block.id);
    onDragStartBlock(block.id);
  }

  function handleDragEnd() {
    onDragStartBlock(null);
    setDragOverMode('none');
  }

  function handleDragOver(e: DragEvent, mode: 'after' | 'inside') {
    if (!editable || draggedBlockId === block.id) return;
    if (!draggedBlockId && !e.dataTransfer.types.includes('text/plain')) return;
    e.preventDefault();
    e.stopPropagation();
    setDragOverMode(mode);
  }

  async function handleDrop(e: DragEvent, mode: 'after' | 'inside') {
    e.preventDefault();
    e.stopPropagation();
    const sourceId = draggedBlockId || e.dataTransfer.getData('text/plain');
    setDragOverMode('none');
    onDragStartBlock(null);
    if (!editable || !sourceId || sourceId === block.id) return;
    await onDropOnBlock(sourceId, block, mode);
  }

  async function handleMoveUp() {
    if (index <= 0) return;
    const targetPrev = siblings[index - 1];
    await onMoveBlockQuick(block, {
      targetParentId: block.parentId,
      beforeBlockId: targetPrev.id,
    });
  }

  async function handleMoveDown() {
    if (index >= siblings.length - 1) return;
    const targetNext = siblings[index + 1];
    await onMoveBlockQuick(block, {
      targetParentId: block.parentId,
      afterBlockId: targetNext.id,
    });
  }

  // Renderers per block type
  function renderContent() {
    switch (block.type) {
      case 'HEADING': {
        const level = (Number(draft.level) || 1) as 1 | 2 | 3;
        const text = String(draft.text ?? '');
        const headingClass =
          level === 1
            ? 'text-2xl font-bold'
            : level === 2
              ? 'text-xl font-semibold'
              : 'text-lg font-semibold';

        if (!editable) {
          return <div className={`text-slate-900 ${headingClass}`}>{text}</div>;
        }

        return (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {([1, 2, 3] as const).map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => {
                    const next = { ...draft, level: lv };
                    setDraft(next);
                    void commitDraft(next);
                  }}
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold transition-colors cursor-pointer ${
                    level === lv
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  H{lv}
                </button>
              ))}
              <span className="ml-auto text-[11px] text-slate-400">{text.length}/200</span>
            </div>
            <input
              type="text"
              maxLength={200}
              value={text}
              onChange={(e) => updateField({ text: e.target.value })}
              onBlur={() => {
                if (dirty && text.trim()) void commitDraft();
              }}
              placeholder={t('editor.fields.headingPlaceholder')}
              className={`w-full rounded-lg border border-transparent bg-transparent px-1 py-1 text-slate-900 placeholder:text-slate-400 hover:border-slate-200 focus:border-indigo-400 focus:bg-white focus:outline-none ${headingClass}`}
            />
          </div>
        );
      }

      case 'TEXT': {
        const text = String(draft.text ?? '');
        if (!editable) {
          return (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{text}</p>
          );
        }
        return (
          <div>
            <textarea
              rows={Math.max(2, Math.min(10, text.split('\n').length + 1))}
              maxLength={10000}
              value={text}
              onChange={(e) => updateField({ text: e.target.value })}
              onBlur={() => {
                if (dirty) void commitDraft();
              }}
              placeholder={t('editor.fields.textPlaceholder')}
              className="w-full resize-y rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 hover:border-slate-200 focus:border-indigo-400 focus:bg-white focus:outline-none"
            />
          </div>
        );
      }

      case 'POST': {
        const title = String(draft.title ?? '');
        const body = String(draft.body ?? '');
        const tags = Array.isArray(draft.tags) ? (draft.tags as string[]) : [];
        const authorName = String(block.data.authorName ?? t('common.unknown'));
        const createdAt =
          typeof block.data.createdAt === 'string'
            ? formatLocalizedDate(block.data.createdAt, i18n.language)
            : formatLocalizedDate(block.createdAt, i18n.language);

        const addTag = () => {
          const clean = tagInput.trim();
          if (!clean || tags.length >= 5 || tags.includes(clean)) return;
          const next = { ...draft, tags: [...tags, clean] };
          setDraft(next);
          setTagInput('');
          setDirty(true);
        };

        const removeTag = (tagToRemove: string) => {
          const next = { ...draft, tags: tags.filter((tg) => tg !== tagToRemove) };
          setDraft(next);
          setDirty(true);
        };

        return (
          <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <Badge tone="indigo">{t('editor.blockTypes.POST')}</Badge>
              <span>{t('editor.fields.postMeta', { author: authorName, date: createdAt })}</span>
            </div>

            {editable ? (
              <>
                <input
                  type="text"
                  maxLength={255}
                  value={title}
                  onChange={(e) => updateField({ title: e.target.value })}
                  placeholder={t('editor.fields.postTitlePlaceholder')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <textarea
                  rows={3}
                  value={body}
                  onChange={(e) => updateField({ body: e.target.value })}
                  placeholder={t('editor.fields.postBodyPlaceholder')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
                />
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700"
                      >
                        #{tag}
                        <button
                          type="button"
                          onClick={() => removeTag(tag)}
                          className="text-indigo-400 hover:text-indigo-700 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  {tags.length < 5 && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={50}
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTag();
                          }
                        }}
                        placeholder={t('editor.fields.tagPlaceholder')}
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                      <Button type="button" size="sm" variant="secondary" onClick={addTag}>
                        {t('editor.fields.addTag')}
                      </Button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <h3 className="text-base font-semibold text-slate-900">{title}</h3>
                {body && <p className="whitespace-pre-wrap text-sm text-slate-700">{body}</p>}
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <Badge key={tag} tone="indigo">
                        #{tag}
                      </Badge>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        );
      }

      case 'IMAGE': {
        const url = String(draft.url ?? '');
        const alt = String(draft.alt ?? '');
        const caption = String(draft.caption ?? '');

        return (
          <figure className="space-y-2.5">
            {url && (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                <img
                  src={url}
                  alt={alt}
                  loading="lazy"
                  decoding="async"
                  className="mx-auto max-h-96 w-full object-contain"
                />
              </div>
            )}
            {editable ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  maxLength={255}
                  value={alt}
                  onChange={(e) => updateField({ alt: e.target.value })}
                  onBlur={() => {
                    if (dirty) void commitDraft();
                  }}
                  placeholder={t('editor.fields.imageAltPlaceholder')}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="text"
                  maxLength={500}
                  value={caption}
                  onChange={(e) => updateField({ caption: e.target.value })}
                  onBlur={() => {
                    if (dirty) void commitDraft();
                  }}
                  placeholder={t('editor.fields.imageCaptionPlaceholder')}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            ) : (
              caption && (
                <figcaption className="text-center text-xs text-slate-500">{caption}</figcaption>
              )
            )}
          </figure>
        );
      }

      case 'CHECKLIST': {
        const items = Array.isArray(draft.items) ? (draft.items as ChecklistItem[]) : [];

        const toggleDone = (idx: number) => {
          if (!editable) return;
          const nextItems = items.map((item, i) =>
            i === idx ? { ...item, done: !item.done } : item
          );
          const next = { ...draft, items: nextItems };
          setDraft(next);
          void commitDraft(next);
        };

        const updateItemText = (idx: number, text: string) => {
          const nextItems = items.map((item, i) => (i === idx ? { ...item, text } : item));
          updateField({ items: nextItems });
        };

        const removeItem = (idx: number) => {
          const nextItems = items.filter((_, i) => i !== idx);
          const next = { ...draft, items: nextItems };
          setDraft(next);
          void commitDraft(next);
        };

        const addItem = () => {
          const clean = newCheckItem.trim();
          if (!clean || items.length >= 50) return;
          const nextItems = [...items, { text: clean, done: false }];
          const next = { ...draft, items: nextItems };
          setDraft(next);
          setNewCheckItem('');
          void commitDraft(next);
        };

        return (
          <div className="space-y-2">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={item.done}
                  disabled={!editable}
                  onChange={() => toggleDone(idx)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer disabled:cursor-default"
                />
                {editable ? (
                  <>
                    <input
                      type="text"
                      maxLength={500}
                      value={item.text}
                      onChange={(e) => updateItemText(idx, e.target.value)}
                      onBlur={() => {
                        if (dirty) void commitDraft();
                      }}
                      className={`flex-1 rounded-md border border-transparent px-1.5 py-0.5 text-sm hover:border-slate-200 focus:border-indigo-400 focus:bg-white focus:outline-none ${
                        item.done ? 'text-slate-400 line-through' : 'text-slate-800'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      className="rounded p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      aria-label={t('common.delete')}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <span
                    className={`text-sm ${
                      item.done ? 'text-slate-400 line-through' : 'text-slate-800'
                    }`}
                  >
                    {item.text}
                  </span>
                )}
              </div>
            ))}

            {editable && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  maxLength={500}
                  disabled={items.length >= 50}
                  value={newCheckItem}
                  onChange={(e) => setNewCheckItem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addItem();
                    }
                  }}
                  placeholder={
                    items.length >= 50
                      ? t('editor.fields.checklistLimit')
                      : t('editor.fields.checklistItemPlaceholder')
                  }
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!newCheckItem.trim() || items.length >= 50}
                  onClick={addItem}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('editor.fields.addChecklistItem')}
                </Button>
              </div>
            )}
          </div>
        );
      }

      case 'TOGGLE': {
        const title = String(draft.title ?? '');
        return (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const nextCollapsed = !collapsed;
                  setCollapsed(nextCollapsed);
                  if (editable) {
                    const next = { ...draft, collapsed: nextCollapsed };
                    setDraft(next);
                    void commitDraft(next);
                  }
                }}
                aria-expanded={!collapsed}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                {collapsed ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {editable ? (
                <input
                  type="text"
                  maxLength={200}
                  value={title}
                  onChange={(e) => updateField({ title: e.target.value })}
                  onBlur={() => {
                    if (dirty && title.trim()) void commitDraft();
                  }}
                  placeholder={t('editor.fields.toggleTitlePlaceholder')}
                  className="flex-1 rounded-lg border border-transparent px-1.5 py-1 text-sm font-semibold text-slate-900 hover:border-slate-200 focus:border-indigo-400 focus:bg-white focus:outline-none"
                />
              ) : (
                <span className="text-sm font-semibold text-slate-900">{title}</span>
              )}

              <span className="text-[10px] font-medium text-slate-400">L{nextToggleDepth}</span>
            </div>

            {!collapsed && (
              <div
                onDragOver={(e) => handleDragOver(e, 'inside')}
                onDragLeave={() => setDragOverMode('none')}
                onDrop={(e) => void handleDrop(e, 'inside')}
                className={`ml-4 border-l-2 pl-4 space-y-2.5 transition-colors ${
                  dragOverMode === 'inside'
                    ? 'border-indigo-500 bg-indigo-50/40 rounded-r-xl py-2'
                    : 'border-slate-200/90'
                }`}
              >
                {block.children.map((child, childIdx) => (
                  <BlockItem
                    key={child.id}
                    block={child}
                    siblings={block.children}
                    index={childIdx}
                    toggleDepth={nextToggleDepth}
                    editable={editable}
                    highlightedBlockId={highlightedBlockId}
                    draggedBlockId={draggedBlockId}
                    onDragStartBlock={onDragStartBlock}
                    onDropOnBlock={onDropOnBlock}
                    onCreateBlock={onCreateBlock}
                    onUpdateBlock={onUpdateBlock}
                    onMoveBlockQuick={onMoveBlockQuick}
                    onOpenMoveModal={onOpenMoveModal}
                    onOpenHistoryModal={onOpenHistoryModal}
                    onRequestDelete={onRequestDelete}
                  />
                ))}

                {editable && (
                  <div className="pt-1">
                    <BlockTypeMenu
                      compact
                      disableToggle={!canNestToggleInside}
                      label={t('editor.addInsideToggle')}
                      onSelect={(type) =>
                        onCreateBlock(type, { parentId: block.id, position: 'bottom' })
                      }
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      }
    }
  }

  const isHighlighted = highlightedBlockId === block.id;

  return (
    <div
      data-block-id={block.id}
      draggable={editable}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragOver={(e) => handleDragOver(e, 'after')}
      onDragLeave={() => setDragOverMode('none')}
      onDrop={(e) => void handleDrop(e, 'after')}
      className={`group/block relative rounded-xl border bg-white p-3.5 transition-all ${
        isHighlighted
          ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-50/20'
          : draggedBlockId === block.id
            ? 'opacity-50 border-indigo-300'
            : dragOverMode === 'after'
              ? 'border-b-2 border-b-indigo-500 border-slate-200'
              : 'border-slate-200/80 hover:border-slate-300/90'
      }`}
    >
      {/* Block Action Bar */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {editable && (
            <span
              title={t('editor.dragHandle')}
              className="cursor-grab rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" />
            </span>
          )}
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {block.type}
          </span>
          <span className="text-[10px] text-slate-400">v{block.version}</span>

          {saveStatus === 'saving' && (
            <span className="inline-flex items-center gap-1 text-[11px] text-indigo-600">
              <Loader2 className="h-3 w-3 animate-spin" />
              {t('editor.saving')}
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600">
              <Check className="h-3 w-3" />
              {t('editor.saved')}
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="text-[11px] text-rose-600">{t('editor.saveFailed')}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {editable && dirty && (
            <Button
              type="button"
              size="sm"
              onClick={() => void commitDraft()}
              isLoading={saveStatus === 'saving'}
              className="h-7 px-2.5 text-xs"
            >
              {t('editor.saveBlock')}
            </Button>
          )}

          {editable && (
            <>
              <button
                type="button"
                disabled={index <= 0}
                onClick={() => void handleMoveUp()}
                title={t('editor.moveUp')}
                aria-label={t('editor.moveUp')}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={index >= siblings.length - 1}
                onClick={() => void handleMoveDown()}
                title={t('editor.moveDown')}
                aria-label={t('editor.moveDown')}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenMoveModal(block)}
                title={t('editor.moveTo')}
                aria-label={t('editor.moveTo')}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <FolderInput className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onOpenHistoryModal(block)}
            title={t('editor.history')}
            aria-label={t('editor.history')}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <History className="h-3.5 w-3.5" />
          </button>

          {editable && (
            <button
              type="button"
              onClick={() => onRequestDelete(block)}
              title={t('editor.deleteBlock')}
              aria-label={t('editor.deleteBlock')}
              className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Block Content */}
      {renderContent()}

      {/* Insert Below Control */}
      {editable && (
        <div className="mt-2.5 flex justify-end opacity-100 sm:opacity-0 sm:group-hover/block:opacity-100 sm:focus-within:opacity-100 transition-opacity">
          <BlockTypeMenu
            compact
            disableToggle={toggleDepth >= 3}
            label={t('editor.addBlockBelow')}
            onSelect={(type) =>
              onCreateBlock(type, { parentId: block.parentId, afterBlockId: block.id })
            }
          />
        </div>
      )}
    </div>
  );
}
