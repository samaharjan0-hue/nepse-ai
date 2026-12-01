import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, Filter, Search, X } from 'lucide-react';
import { useStocks } from '../api/hooks';
import type { Action, StockListItem } from '../api/types';
import { ActionBadge, Card, ErrorCard, PageHeader, RangeBar, Skeleton, WatchButton } from '../components/ui';
import { changeColor, cn, compact, fmt, pct, rs } from '../lib/format';

type SortField = 'symbol' | 'ltp' | 'changePct' | 'volume' | 'score';
type SortDir = 'asc' | 'desc';

const SIGNAL_OPTIONS: ('ALL' | 'BUY_ANY' | 'SELL_ANY' | Action)[] = [
  'ALL',
  'BUY_ANY',
  'SELL_ANY',
  'STRONG BUY',
  'BUY',
  'HOLD',
  'SELL',
  'STRONG SELL',
];

export function MarketsPage() {
  const { data: stocks = [], isLoading, isError, error, refetch } = useStocks();
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState('ALL');
  const [signalFilter, setSignalFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortField>('volume');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const sectors = useMemo(() => {
    const set = new Set<string>();
    for (const s of stocks) if (s.sector) set.add(s.sector);
    return [...set].sort();
  }, [stocks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stocks
      .filter((s) => {
        if (q && !s.symbol.toLowerCase().includes(q) && !s.name.toLowerCase().includes(q)) return false;
        if (sector !== 'ALL' && s.sector !== sector) return false;
        if (signalFilter !== 'ALL') {
          const act = s.signal?.action;
          if (!act) return false;
          if (signalFilter === 'BUY_ANY') return act === 'BUY' || act === 'STRONG BUY';
          if (signalFilter === 'SELL_ANY') return act === 'SELL' || act === 'STRONG SELL';
          if (act !== signalFilter) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dir = sortDir === 'asc' ? 1 : -1;
        switch (sortBy) {
          case 'symbol':
            return a.symbol.localeCompare(b.symbol) * dir;
          case 'ltp':
            return (a.ltp - b.ltp) * dir;
          case 'changePct':
            return (a.changePct - b.changePct) * dir;
          case 'volume':
            return (a.volume - b.volume) * dir;
          case 'score':
            return ((a.signal?.score ?? -999) - (b.signal?.score ?? -999)) * dir;
        }
      });
  }, [stocks, query, sector, signalFilter, sortBy, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'symbol' ? 'asc' : 'desc');
    }
  };

  const SortIcon = ({ field }: { field: SortField }) =>
    sortBy !== field ? (
      <ArrowUpDown className="h-3 w-3 opacity-40" />
    ) : sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-sky-500" />
    ) : (
      <ArrowDown className="h-3 w-3 text-sky-500" />
    );

  const rowTint = (s: StockListItem) =>
    s.changePct > 0
      ? 'hover:bg-emerald-500/5'
      : s.changePct < 0
        ? 'hover:bg-red-500/5'
        : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50';

  return (
    <div className="space-y-4">
      <PageHeader
        title="NEPSE Markets"
        subtitle={`${filtered.length} of ${stocks.length} listed stocks`}
      />

      {isError && <ErrorCard error={error} onRetry={() => refetch()} title="Failed to load stocks list" />}

      {/* Filter Bar */}
      <Card className="p-3.5 sm:p-4">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {/* Text Search */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter symbol or company..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Sector */}
          <div className="relative">
            <Filter className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <select
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="ALL">All Sectors ({sectors.length})</option>
              {sectors.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          {/* Signal */}
          <select
            value={signalFilter}
            onChange={(e) => setSignalFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {SIGNAL_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt === 'ALL'
                  ? 'All AI Signals'
                  : opt === 'BUY_ANY'
                    ? 'All BUY (Buy + Strong Buy)'
                    : opt === 'SELL_ANY'
                      ? 'All SELL (Sell + Strong Sell)'
                      : opt}
              </option>
            ))}
          </select>

          {/* Sort dropdown (handy on mobile too) */}
          <div className="flex gap-1.5">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortField)}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="volume">Sort: Volume</option>
              <option value="changePct">Sort: % Change</option>
              <option value="score">Sort: AI Score</option>
              <option value="ltp">Sort: LTP</option>
              <option value="symbol">Sort: Symbol</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              title="Toggle sort direction"
              className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-slate-600 hover:text-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
            >
              {sortDir === 'asc' ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </Card>

      {/* Loading State */}
      {isLoading ? (
        <Card>
          <div className="space-y-2.5">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="py-12 text-center">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            No stocks match your current filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSector('ALL');
              setSignalFilter('ALL');
            }}
            className="mt-3 rounded-xl bg-sky-500/15 px-3.5 py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 cursor-pointer"
          >
            Reset Filters
          </button>
        </Card>
      ) : (
        <>
          {/* Mobile Card List (<= sm) */}
          <div className="space-y-2.5 md:hidden">
            {filtered.map((s) => (
              <Link
                key={s.symbol}
                to={`/stock/${encodeURIComponent(s.symbol)}`}
                className="glass-card block p-3.5 transition-colors hover:border-sky-500/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-sm text-slate-900 dark:text-white">{s.symbol}</span>
                      {s.signal && <ActionBadge action={s.signal.action} size="xs" />}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{s.name}</p>
                    {s.sector && <p className="text-[10px] text-slate-400">{s.sector}</p>}
                  </div>
                  <div className="flex items-start gap-2 shrink-0">
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{rs(s.ltp)}</div>
                      <div className={cn('text-xs font-bold', changeColor(s.changePct))}>{pct(s.changePct)}</div>
                    </div>
                    <WatchButton symbol={s.symbol} />
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-slate-200/60 pt-2 text-[11px] text-slate-500 dark:border-slate-800/60">
                  <span className="tabular-nums">Vol: {compact(s.volume)}</span>
                  <div className="flex items-center gap-2 w-32">
                    <span className="text-[10px]">52W</span>
                    <RangeBar low={s.low52w} high={s.high52w} current={s.ltp} />
                  </div>
                  {s.signal && (
                    <span className="tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                      Score {s.signal.score > 0 ? `+${Math.round(s.signal.score)}` : Math.round(s.signal.score)}
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>

          {/* Desktop Table (>= md) */}
          <Card padding={false} className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-100/70 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
                    <th className="py-3 pl-4 pr-2 w-10"></th>
                    <th className="py-3 px-2">
                      <button type="button" onClick={() => toggleSort('symbol')} className="inline-flex items-center gap-1 font-semibold hover:text-sky-500 cursor-pointer">
                        Stock <SortIcon field="symbol" />
                      </button>
                    </th>
                    <th className="py-3 px-2 text-right">
                      <button type="button" onClick={() => toggleSort('ltp')} className="inline-flex items-center gap-1 font-semibold hover:text-sky-500 cursor-pointer">
                        LTP <SortIcon field="ltp" />
                      </button>
                    </th>
                    <th className="py-3 px-2 text-right">
                      <button type="button" onClick={() => toggleSort('changePct')} className="inline-flex items-center gap-1 font-semibold hover:text-sky-500 cursor-pointer">
                        Change <SortIcon field="changePct" />
                      </button>
                    </th>
                    <th className="py-3 px-2 text-right">
                      <button type="button" onClick={() => toggleSort('volume')} className="inline-flex items-center gap-1 font-semibold hover:text-sky-500 cursor-pointer">
                        Volume <SortIcon field="volume" />
                      </button>
                    </th>
                    <th className="py-3 px-3 text-center w-36">52W Range</th>
                    <th className="py-3 pl-2 pr-4 text-right">
                      <button type="button" onClick={() => toggleSort('score')} className="inline-flex items-center gap-1 font-semibold hover:text-sky-500 cursor-pointer">
                        AI Signal <SortIcon field="score" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {filtered.map((s) => (
                    <tr key={s.symbol} className={cn('transition-colors', rowTint(s))}>
                      <td className="py-3 pl-4 pr-2">
                        <WatchButton symbol={s.symbol} />
                      </td>
                      <td className="py-3 px-2">
                        <Link to={`/stock/${encodeURIComponent(s.symbol)}`} className="group block">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 group-hover:text-sky-500 dark:text-white">
                              {s.symbol}
                            </span>
                            {s.sector && (
                              <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                {s.sector}
                              </span>
                            )}
                          </div>
                          <div className="max-w-xs truncate text-xs text-slate-500 dark:text-slate-400">{s.name}</div>
                        </Link>
                      </td>
                      <td className="py-3 px-2 text-right font-bold tabular-nums text-slate-900 dark:text-white">
                        {rs(s.ltp)}
                      </td>
                      <td className={cn('py-3 px-2 text-right font-semibold tabular-nums', changeColor(s.changePct))}>
                        <div>{pct(s.changePct)}</div>
                        <div className="text-[11px] opacity-80">
                          {s.change > 0 ? `+${fmt(s.change)}` : fmt(s.change)}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {fmt(s.volume, 0)}
                      </td>
                      <td className="py-3 px-3">
                        <RangeBar low={s.low52w} high={s.high52w} current={s.ltp} />
                        {s.low52w != null && s.high52w != null && (
                          <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-400">
                            <span>{fmt(s.low52w, 0)}</span>
                            <span>{fmt(s.high52w, 0)}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 pl-2 pr-4 text-right">
                        {s.signal ? (
                          <Link
                            to={`/stock/${encodeURIComponent(s.symbol)}`}
                            className="inline-flex flex-col items-end gap-0.5"
                          >
                            <ActionBadge action={s.signal.action} size="xs" />
                            <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                              Score {s.signal.score > 0 ? `+${Math.round(s.signal.score)}` : Math.round(s.signal.score)} ·{' '}
                              {Math.round(s.signal.confidence)}%
                            </span>
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
