import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, Globe, Layers, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { pagesApi } from '../lib/api';
import { formatLocalizedDate } from '../lib/permissions';
import type { ChecklistItem, PublicBlockTreeNode, PublicPageDetail } from '../types/api';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/EmptyState';

function PublicBlockRenderer({ block }: { block: PublicBlockTreeNode }) {
  const { t, i18n } = useTranslation();
  const [collapsed, setCollapsed] = useState(Boolean(block.data.collapsed));

  switch (block.type) {
    case 'HEADING': {
      const level = Number(block.data.level) || 1;
      const cls =
        level === 1
          ? 'text-2xl font-bold text-slate-900'
          : level === 2
            ? 'text-xl font-semibold text-slate-900'
            : 'text-lg font-semibold text-slate-900';
      return <div className={cls}>{String(block.data.text ?? '')}</div>;
    }

    case 'TEXT':
      return (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
          {String(block.data.text ?? '')}
        </p>
      );

    case 'POST': {
      const tags = Array.isArray(block.data.tags) ? (block.data.tags as string[]) : [];
      const author = String(block.data.authorName ?? t('common.unknown'));
      const dateStr =
        typeof block.data.createdAt === 'string'
          ? formatLocalizedDate(block.data.createdAt, i18n.language)
          : formatLocalizedDate(block.createdAt, i18n.language);

      return (
        <article className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <Badge tone="indigo">{t('editor.blockTypes.POST')}</Badge>
            <span>{t('editor.fields.postMeta', { author, date: dateStr })}</span>
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            {String(block.data.title ?? '')}
          </h3>
          {Boolean(block.data.body) && (
            <p className="whitespace-pre-wrap text-sm text-slate-700">
              {String(block.data.body)}
            </p>
          )}
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {tags.map((tag) => (
                <Badge key={tag} tone="indigo">
                  #{tag}
                </Badge>
              ))}
            </div>
          )}
        </article>
      );
    }

    case 'IMAGE': {
      const url = String(block.data.url ?? '');
      const alt = String(block.data.alt ?? '');
      const caption = String(block.data.caption ?? '');
      return (
        <figure className="space-y-2">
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
          {caption && (
            <figcaption className="text-center text-xs text-slate-500">{caption}</figcaption>
          )}
        </figure>
      );
    }

    case 'CHECKLIST': {
      const items = Array.isArray(block.data.items) ? (block.data.items as ChecklistItem[]) : [];
      return (
        <ul className="space-y-2">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={item.done}
                readOnly
                disabled
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <span className={item.done ? 'text-slate-400 line-through' : 'text-slate-800'}>
                {item.text}
              </span>
            </li>
          ))}
        </ul>
      );
    }

    case 'TOGGLE':
      return (
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            className="flex w-full items-center gap-2 text-left text-sm font-semibold text-slate-900 cursor-pointer"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
            )}
            <span>{String(block.data.title ?? '')}</span>
          </button>

          {!collapsed && block.children.length > 0 && (
            <div className="ml-3 border-l-2 border-slate-200/90 pl-4 space-y-3 pt-1">
              {block.children.map((child) => (
                <PublicBlockRenderer key={child.id} block={child} />
              ))}
            </div>
          )}
        </div>
      );
  }
}

export default function PublicPageView() {
  const { t, i18n } = useTranslation();
  const { slug } = useParams<{ slug: string }>();

  const [page, setPage] = useState<PublicPageDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setNotFound(false);
    pagesApi
      .getPublicBySlug(slug)
      .then((res) => setPage(res.data))
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Minimal Public Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Layers className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold text-slate-900">{t('common.brand')}</span>
            <Badge tone="emerald" className="hidden sm:inline-flex">
              <Globe className="h-3 w-3" />
              {t('publicPage.readOnlyBadge')}
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <Link to="/login">
              <Button type="button" size="sm" variant="secondary">
                {t('publicPage.signInCta')}
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 space-y-4">
            <Skeleton className="h-9 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : notFound || !page ? (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-slate-900">
              {t('publicPage.unavailableTitle')}
            </h1>
            <p className="mt-2 text-sm text-slate-500">{t('publicPage.unavailableDesc')}</p>
            <div className="mt-6">
              <Link to="/login">
                <Button variant="secondary">{t('publicPage.signInCta')}</Button>
              </Link>
            </div>
          </div>
        ) : (
          <article className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-10 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <Badge tone="emerald">
                <Globe className="h-3 w-3" />
                {t('status.published')}
              </Badge>
              <span>
                {t('pageView.ownerUpdated', {
                  owner: page.owner?.username ?? t('common.unknown'),
                  date: formatLocalizedDate(page.updatedAt, i18n.language),
                })}
              </span>
            </div>

            <h1 className="mt-4 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {page.title}
            </h1>

            <div className="mt-8 space-y-5">
              {page.blocks.length === 0 ? (
                <p className="text-sm text-slate-400">{t('publicPage.emptyContent')}</p>
              ) : (
                page.blocks.map((block) => <PublicBlockRenderer key={block.id} block={block} />)
              )}
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
