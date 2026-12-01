import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Newspaper, Search, X } from 'lucide-react';
import { useNews } from '../api/hooks';
import type { NewsItem } from '../api/types';
import { Card, ErrorCard, PageHeader, SentimentPill, Skeleton } from '../components/ui';
import { cn, timeAgo } from '../lib/format';

function NewsImage({ src, alt, source }: { src: string | null; alt: string; source: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="flex h-36 w-full items-center justify-center bg-gradient-to-br from-slate-800 via-navy-800 to-sky-950 text-sky-400/70">
        <div className="text-center">
          <Newspaper className="mx-auto h-8 w-8 opacity-75" />
          <span className="mt-1 block text-[10px] font-semibold uppercase tracking-widest opacity-70">{source}</span>
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-36 w-full object-cover transition-transform duration-300 group-hover:scale-105"
    />
  );
}

export function NewsPage() {
  const [query, setQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [source, setSource] = useState<'ALL' | 'Merolagani' | 'ShareSansar'>('ALL');
  const [sentiment, setSentiment] = useState<'ALL' | NewsItem['sentiment']>('ALL');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  const { data: articles = [], isLoading, isError, error, refetch } = useNews({ q: debouncedQ || undefined, limit: 60 });

  const filtered = useMemo(() => {
    return articles.filter((a) => {
      if (source !== 'ALL' && a.source !== source) return false;
      if (sentiment !== 'ALL' && a.sentiment !== sentiment) return false;
      return true;
    });
  }, [articles, source, sentiment]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="NEPSE News & Sentiment"
        subtitle="Curated headlines from Merolagani and ShareSansar with AI sentiment tagging"
      />

      {isError && <ErrorCard error={error} onRetry={() => refetch()} title="Failed to load news feed" />}

      {/* Filter Bar */}
      <Card className="p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search headlines (e.g. dividend, IPO, NABIL, hydropower)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800/80 shrink-0">
            {(['ALL', 'Merolagani', 'ShareSansar'] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSource(src)}
                className={cn(
                  'rounded-lg px-3 py-1.5 font-semibold transition-all cursor-pointer',
                  source === src
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                )}
              >
                {src === 'ALL' ? 'All Sources' : src}
              </button>
            ))}
          </div>
        </div>

        {/* Sentiment Chips */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="mr-1 text-[11px] font-semibold text-slate-500">Sentiment:</span>
          {(['ALL', 'positive', 'neutral', 'negative'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSentiment(s)}
              className={cn(
                'rounded-full px-3 py-1 font-semibold capitalize transition-all cursor-pointer',
                sentiment === s
                  ? s === 'positive'
                    ? 'bg-emerald-500 text-white'
                    : s === 'negative'
                      ? 'bg-red-500 text-white'
                      : s === 'neutral'
                        ? 'bg-amber-500 text-white'
                        : 'bg-sky-500 text-white'
                  : 'border border-slate-200 bg-white/60 text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300',
              )}
            >
              {s === 'ALL' ? 'All' : s}
            </button>
          ))}
        </div>
      </Card>

      {/* News Grid */}
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} padding={false} className="overflow-hidden">
              <Skeleton className="h-36 w-full rounded-none" />
              <div className="p-4 space-y-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="py-12 text-center">
          <Newspaper className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No news articles match your filters.</p>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <Card key={item.id} padding={false} className="group flex flex-col overflow-hidden hover:border-sky-500/40">
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block overflow-hidden"
              >
                <NewsImage src={item.image} alt={item.title} source={item.source} />
              </a>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-sky-600 dark:text-sky-400">{item.source}</span>
                    <span className="text-slate-400">{timeAgo(item.publishedAt)}</span>
                  </div>

                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 block text-sm font-bold leading-snug text-slate-900 hover:text-sky-500 dark:text-white dark:hover:text-sky-400"
                  >
                    {item.title}
                  </a>

                  {item.summary && (
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.summary}
                    </p>
                  )}
                </div>

                <div className="mt-3.5 space-y-2.5 border-t border-slate-200/70 pt-3 dark:border-slate-800/70">
                  {item.symbols.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.symbols.slice(0, 6).map((sym) => (
                        <Link
                          key={sym}
                          to={`/stock/${encodeURIComponent(sym)}`}
                          className="rounded-md bg-sky-500/10 px-2 py-0.5 text-[11px] font-bold text-sky-600 hover:bg-sky-500/20 dark:text-sky-400"
                        >
                          {sym}
                        </Link>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <SentimentPill sentiment={item.sentiment} />
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-sky-500 dark:text-slate-400"
                    >
                      Read <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
