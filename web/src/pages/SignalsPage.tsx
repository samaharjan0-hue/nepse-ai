import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Brain, Search, Sparkles, X } from 'lucide-react';
import { useSignals } from '../api/hooks';
import { ActionBadge, Card, ErrorCard, PageHeader, Skeleton, WatchButton } from '../components/ui';
import { changeColor, cn, dateStr, pct, rs, signed } from '../lib/format';

type SignalTab = 'ALL' | 'BUY' | 'SELL' | 'HOLD';

export function SignalsPage() {
  const [tab, setTab] = useState<SignalTab>('ALL');
  const [query, setQuery] = useState('');
  const apiAction = tab === 'ALL' ? undefined : tab;
  const { data, isLoading, isError, error, refetch } = useSignals(apiAction, 200);

  const items = useMemo(() => {
    const list = data?.items ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (i) =>
        i.symbol.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q) ||
        (i.sector ?? '').toLowerCase().includes(q) ||
        i.topReason.toLowerCase().includes(q),
    );
  }, [data?.items, query]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="AI Signals Screener"
        subtitle="Algorithmic buy, hold, and sell calls ranked by conviction"
      />

      {/* Model Accuracy Banner */}
      <Card className="border-sky-500/25 bg-gradient-to-r from-sky-500/10 via-transparent to-emerald-500/10">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-500">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Ensemble AI Signal Model
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Combines technical rules, ML classifier, fundamentals, and NEPSE news sentiment
                {data?.asOf ? ` · Updated ${dateStr(data.asOf, true)}` : ''}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="rounded-xl bg-white/80 px-3.5 py-2 text-center ring-1 ring-slate-200 dark:bg-slate-900/70 dark:ring-slate-700/80">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Backtest Accuracy
              </div>
              <div className="text-base font-extrabold tabular-nums text-sky-600 dark:text-sky-400">
                {data?.model?.backtestAccuracy != null ? `${data.model.backtestAccuracy.toFixed(1)}%` : '—'}
              </div>
            </div>
            {data?.model?.trainedAt && (
              <div className="hidden sm:block rounded-xl bg-white/80 px-3.5 py-2 text-center ring-1 ring-slate-200 dark:bg-slate-900/70 dark:ring-slate-700/80">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Last Trained</div>
                <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                  {dateStr(data.model.trainedAt)}
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>

      {isError && <ErrorCard error={error} onRetry={() => refetch()} title="Failed to load AI signals" />}

      {/* Tabs & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white/80 p-1 text-xs dark:border-slate-800 dark:bg-slate-900/80">
          {(
            [
              ['ALL', 'All'],
              ['BUY', 'Buy'],
              ['SELL', 'Sell'],
              ['HOLD', 'Hold'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={cn(
                'rounded-lg px-3.5 py-1.5 font-bold transition-all cursor-pointer',
                tab === key
                  ? key === 'BUY'
                    ? 'bg-emerald-500 text-white shadow-sm'
                    : key === 'SELL'
                      ? 'bg-red-500 text-white shadow-sm'
                      : key === 'HOLD'
                        ? 'bg-amber-500 text-white shadow-sm'
                        : 'bg-sky-500 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter symbol, sector, or reason..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-8 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-white"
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
      </div>

      {/* Results Grid */}
      {isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i}>
              <Skeleton className="h-24 w-full" />
            </Card>
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card className="py-12 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No signals found for this filter.</p>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {items.map((item) => {
            const scoreNorm = Math.max(0, Math.min(100, (item.score + 100) / 2));
            return (
              <Link
                key={item.symbol}
                to={`/stock/${encodeURIComponent(item.symbol)}`}
                className="glass-card group block p-4 transition-all hover:border-sky-500/45"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-extrabold text-slate-900 group-hover:text-sky-500 dark:text-white">
                        {item.symbol}
                      </span>
                      <ActionBadge action={item.action} size="sm" />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{item.name}</p>
                    {item.sector && (
                      <span className="mt-1 inline-block rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        {item.sector}
                      </span>
                    )}
                  </div>

                  <div className="flex items-start gap-2 shrink-0">
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{rs(item.ltp)}</div>
                      <div className={cn('text-xs font-bold', changeColor(item.changePct))}>
                        {pct(item.changePct)}
                      </div>
                    </div>
                    <WatchButton symbol={item.symbol} />
                  </div>
                </div>

                {/* Score + Confidence bar */}
                <div className="mt-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">
                      Score:{' '}
                      <strong
                        className={cn(
                          item.score >= 15 ? 'text-up' : item.score <= -15 ? 'text-down' : 'text-hold',
                        )}
                      >
                        {signed(item.score, 0)}
                      </strong>
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Confidence: <strong className="text-slate-800 dark:text-slate-200">{Math.round(item.confidence)}%</strong>
                    </span>
                  </div>
                  <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={cn(
                        'h-full rounded-full',
                        item.score >= 15 ? 'bg-emerald-500' : item.score <= -15 ? 'bg-red-500' : 'bg-amber-400',
                      )}
                      style={{ width: `${scoreNorm}%` }}
                    />
                  </div>
                </div>

                {/* Top Reason */}
                <p className="mt-2.5 line-clamp-2 rounded-lg bg-slate-100/70 px-2.5 py-1.5 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
                  {item.topReason}
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
