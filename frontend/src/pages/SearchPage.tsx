import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileText,
  Search as SearchIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translateApiError } from '../i18n/errorTranslator';
import { pagesApi, searchApi } from '../lib/api';
import { formatLocalizedDate } from '../lib/permissions';
import type { PageSummary, SearchMeta, SearchResultItem } from '../types/api';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState, Skeleton } from '../components/ui/EmptyState';

export default function SearchPage() {
  const { t, i18n } = useTranslation();

  const [keyword, setKeyword] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [pageFilter, setPageFilter] = useState('');
  const [accessiblePages, setAccessiblePages] = useState<PageSummary[]>([]);
  const [page, setPage] = useState(1);

  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [meta, setMeta] = useState<SearchMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    pagesApi
      .list({ limit: 100, page: 1, scope: 'all' })
      .then((res) => setAccessiblePages(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(keyword.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const runSearch = useCallback(async () => {
    if (!debouncedQuery) {
      setResults([]);
      setMeta(null);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await searchApi.search({
        q: debouncedQuery,
        page,
        limit: 15,
        pageId: pageFilter || undefined,
      });
      setResults(res.data);
      setMeta(res.meta ?? null);
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, page, pageFilter, t]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          {t('search.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-500">{t('search.subtitle')}</p>
      </div>

      {/* Search Bar & Page Filter */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:flex-row">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            autoFocus
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={t('search.inputPlaceholder')}
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <select
          aria-label={t('search.allPagesFilter')}
          value={pageFilter}
          onChange={(e) => {
            setPageFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 sm:w-64 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="">{t('search.allPagesFilter')}</option>
          {accessiblePages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {!debouncedQuery ? (
        <EmptyState
          icon={<SearchIcon className="h-5 w-5" />}
          title={t('search.startTitle')}
          description={t('search.startDesc')}
        />
      ) : loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <EmptyState
          icon={<SearchIcon className="h-5 w-5" />}
          title={t('search.noResultsTitle')}
          description={t('search.noResultsDesc', { query: debouncedQuery })}
        />
      ) : (
        <div className="space-y-4">
          {meta && (
            <p className="text-xs font-medium text-slate-500">
              {t('search.resultsCount', { total: meta.total, query: meta.q })}
            </p>
          )}

          <div className="space-y-2.5">
            {results.map((item) => (
              <Link
                key={item.blockId}
                to={`/pages/${item.pageId}?block=${item.blockId}`}
                className="group block rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs transition-all hover:border-indigo-200 hover:shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-slate-400 group-hover:text-indigo-500" />
                    <span className="text-sm font-semibold text-slate-900 group-hover:text-indigo-600">
                      {item.pageTitle}
                    </span>
                    <Badge tone="neutral">{item.blockType}</Badge>
                  </div>
                  <span className="text-xs text-slate-400">
                    {formatLocalizedDate(item.updatedAt, i18n.language)}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-sm text-slate-600">{item.preview}</p>

                <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 opacity-0 transition-opacity group-hover:opacity-100">
                  {t('search.openBlock')}
                  <ArrowRight className="h-3 w-3" />
                </span>
              </Link>
            ))}
          </div>

          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200/80 pt-4 text-xs text-slate-500">
              <span>{t('common.pageOf', { page: meta.page, totalPages: meta.totalPages })}</span>
              <div className="flex items-center gap-2">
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
        </div>
      )}
    </div>
  );
}
