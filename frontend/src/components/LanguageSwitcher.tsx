import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { setAppLanguage, type AppLanguage } from '../i18n';

interface LanguageOption {
  code: AppLanguage;
  flag: string;
  label: string;
}

const LANGUAGES: LanguageOption[] = [
  { code: 'en', flag: '🇬🇧', label: 'English' },
  { code: 'th', flag: '🇹🇭', label: 'ภาษาไทย' },
];

export function LanguageSwitcher({
  compact = false,
  placement = 'down',
  fullWidth = false,
}: {
  compact?: boolean;
  placement?: 'down' | 'up';
  fullWidth?: boolean;
}) {
  const { i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentCode: AppLanguage = i18n.language === 'th' ? 'th' : 'en';
  const currentLang = LANGUAGES.find((l) => l.code === currentCode) ?? LANGUAGES[0];

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function handleSelect(code: AppLanguage) {
    setAppLanguage(code);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className={`relative text-left ${fullWidth ? 'block w-full' : 'inline-block'}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Language switcher"
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200/90 bg-white font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30 cursor-pointer ${
          fullWidth ? 'w-full justify-between px-3 py-2 text-xs' : compact ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        <span className="inline-flex items-center gap-2">
          <Globe className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span>{currentLang.label}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Select language"
          className={`absolute z-50 rounded-xl border border-slate-200/90 bg-white p-1 shadow-lg ring-1 ring-slate-900/5 ${
            fullWidth ? 'left-0 right-0 w-full' : 'right-0 w-40'
          } ${
            placement === 'up'
              ? 'bottom-full mb-1.5 origin-bottom'
              : 'top-full mt-1.5 origin-top-right'
          }`}
        >
          {LANGUAGES.map((option) => {
            const isSelected = option.code === currentCode;
            return (
              <button
                key={option.code}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(option.code)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span aria-hidden="true">{option.flag}</span>
                  <span>{option.label}</span>
                </span>
                {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
