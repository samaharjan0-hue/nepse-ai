import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Star, Trash2 } from 'lucide-react';
import { useStocks } from '../api/hooks';
import { ActionBadge, Card, ErrorCard, PageHeader, RangeBar, Skeleton } from '../components/ui';
import { changeColor, cn, compact, fmt, pct, rs } from '../lib/format';
import { useWatchlist } from '../lib/storage';

const SUGGESTED = ['NABIL', 'NICA', 'NTC', 'UPPER', 'SHIVM', 'NLIC', 'HIDCL', 'GBIME'];

export function WatchlistPage() {
  const { symbols, add, remove } = useWatchlist();
  const { data: stocks = [], isLoading, isError, error, refetch } = useStocks();

  const stockMap = useMemo(() => {
    const m = new Map(stocks.map((s) => [s.symbol.toUpperCase(), s]));
    return m;
  }, [stocks]);

  const rows = useMemo(() => {
    return symbols.map((sym) => ({
      symbol: sym,
      stock: stockMap.get(sym) ?? null,
    }));
  }, [symbols, stockMap]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="My Watchlist"
        subtitle={`${symbols.length} saved ${symbols.length === 1 ? 'stock' : 'stocks'} · Stored locally on this device`}
        right={
          <Link
            to="/markets"
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-400"
          >
            <Plus className="h-4 w-4" /> Browse Stocks
          </Link>
        }
      />

      {isError && <ErrorCard error={error} onRetry={() => refetch()} title="Could not refresh watchlist quotes" />}

      {symbols.length === 0 ? (
        <Card className="py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
            <Star className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-white">Your watchlist is empty</h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            Star any NEPSE stock to track live prices, 52-week range, and AI buy/sell signals in one place.
          </p>
          <div className="mt-5">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Quick-add popular stocks
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTED.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => add(sym)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-sky-500" /> {sym}
                </button>
              ))}
            </div>
          </div>
        </Card>
      ) : isLoading && stocks.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {symbols.map((s) => (
            <Card key={s}>
              <Skeleton className="h-24 w-full" />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map(({ symbol, stock }) => (
            <Card key={symbol} className="group flex flex-col justify-between hover:border-sky-500/40">
              <div className="flex items-start justify-between gap-2">
                <Link to={`/stock/${encodeURIComponent(symbol)}`} className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-extrabold text-slate-900 group-hover:text-sky-500 dark:text-white">
                      {symbol}
                    </span>
                    {stock?.signal && <ActionBadge action={stock.signal.action} size="xs" />}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {stock?.name ?? 'Loading company info…'}
                  </p>
                </Link>
                <button
                  type="button"
                  onClick={() => remove(symbol)}
                  title={`Remove ${symbol}`}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {stock ? (
                <Link to={`/stock/${encodeURIComponent(symbol)}`} className="mt-4 block space-y-3">
                  <div className="flex items-baseline justify-between tabular-nums">
                    <span className="text-xl font-extrabold text-slate-900 dark:text-white">{rs(stock.ltp)}</span>
                    <span className={cn('text-sm font-bold', changeColor(stock.changePct))}>
                      {pct(stock.changePct)} ({stock.change > 0 ? `+${fmt(stock.change)}` : fmt(stock.change)})
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] tabular-nums text-slate-400">
                      <span>52W L: {fmt(stock.low52w, 0)}</span>
                      <span>H: {fmt(stock.high52w, 0)}</span>
                    </div>
                    <RangeBar low={stock.low52w} high={stock.high52w} current={stock.ltp} />
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-200/70 pt-2.5 text-xs text-slate-500 dark:border-slate-800/70">
                    <span className="tabular-nums">Vol: {compact(stock.volume)}</span>
                    {stock.signal ? (
                      <span className="tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                        AI Score: {stock.signal.score > 0 ? `+${Math.round(stock.signal.score)}` : Math.round(stock.signal.score)} ({Math.round(stock.signal.confidence)}%)
                      </span>
                    ) : (
                      <span>No signal yet</span>
                    )}
                  </div>
                </Link>
              ) : (
                <p className="mt-4 text-xs text-slate-400">Symbol not found in current market list.</p>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
