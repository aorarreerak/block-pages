import { useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronRight,
  FileText,
  Heading,
  Image as ImageIcon,
  Newspaper,
  Plus,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BlockType } from '../../types/api';

interface BlockTypeOption {
  type: BlockType;
  icon: typeof Heading;
}

const BLOCK_TYPE_OPTIONS: BlockTypeOption[] = [
  { type: 'HEADING', icon: Heading },
  { type: 'TEXT', icon: FileText },
  { type: 'POST', icon: Newspaper },
  { type: 'IMAGE', icon: ImageIcon },
  { type: 'CHECKLIST', icon: CheckSquare },
  { type: 'TOGGLE', icon: ChevronRight },
];

export function BlockTypeMenu({
  onSelect,
  label,
  disableToggle = false,
  compact = false,
}: {
  onSelect: (type: BlockType) => void;
  label?: string;
  disableToggle?: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative inline-block text-left">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white font-medium text-slate-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 cursor-pointer ${
          compact ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-xs'
        }`}
      >
        <Plus className="h-3.5 w-3.5" />
        <span>{label ?? t('editor.addBlock')}</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute left-0 z-40 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl ring-1 ring-slate-900/5"
        >
          {BLOCK_TYPE_OPTIONS.map(({ type, icon: Icon }) => {
            const isDisabled = type === 'TOGGLE' && disableToggle;
            return (
              <button
                key={type}
                type="button"
                role="menuitem"
                disabled={isDisabled}
                title={isDisabled ? t('editor.maxDepthReached') : undefined}
                onClick={() => {
                  setOpen(false);
                  onSelect(type);
                }}
                className="flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">
                    {t(`editor.blockTypes.${type}`)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {isDisabled
                      ? t('editor.maxDepthReached')
                      : t(`editor.blockTypes.${type}_desc`)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
