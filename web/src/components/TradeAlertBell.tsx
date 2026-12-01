import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellRing, CheckCheck, ShieldAlert, Target, Trash2, TrendingUp, X } from 'lucide-react';
import { useQueries } from '@tanstack/react-query';
import { api } from '../api/client';
import { useStocks } from '../api/hooks';
import { cn, timeAgo } from '../lib/format';
import { useWatchlist } from '../lib/storage';
import {
  evaluateWatchlistPrices,
  syncAiPlan,
  useTradeAlerts,
  useTradePlans,
  type TradeAlertEvent,
} from '../lib/tradePlans';

/**
 * Mounted once in Layout. Continuously syncs AI trade plans for watchlisted stocks,
 * monitors live prices every 60s, triggers Entry -> SL / Target 1 / Target 2 alerts,
 * and renders both the header notification bell and live toast popups.
 */
export function TradeAlertBell() {
  const { symbols: watchlist } = useWatchlist();
  const plans = useTradePlans();
  const { alerts, unreadCount, markAllRead, clearAll } = useTradeAlerts();
  const { data: stocks = [] } = useStocks();

  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<TradeAlertEvent[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);

  // Fetch AI predictions for any watchlisted stock that doesn't have a saved plan yet
  const missingPlanSymbols = watchlist.filter((s) => !plans[s]);
  const predQueries = useQueries({
    queries: missingPlanSymbols.slice(0, 12).map((sym) => ({
      queryKey: ['prediction', sym],
      queryFn: () => api.prediction(sym),
      staleTime: 5 * 60_000,
    })),
  });

  useEffect(() => {
    for (const q of predQueries) {
      if (q.data?.tradePlan) {
        syncAiPlan(q.data.symbol, q.data.tradePlan, q.data.action, true);
      }
    }
  }, [predQueries]);

  // Evaluate live prices for all watchlisted stocks whenever quotes or plans update
  useEffect(() => {
    if (watchlist.length === 0 || stocks.length === 0) return;
    const map = new Map(stocks.map((s) => [s.symbol.toUpperCase(), { ltp: s.ltp, high: s.high, low: s.low }]));
    const fired = evaluateWatchlistPrices(watchlist, map);
    if (fired.length > 0) {
      setToasts((prev) => [...fired, ...prev].slice(0, 4));
    }
  }, [watchlist, stocks, plans]);

  // Auto-dismiss toasts after 9s
  useEffect(() => {
    if (toasts.length === 0) return;
    const id = setTimeout(() => setToasts((prev) => prev.slice(0, -1)), 9000);
    return () => clearTimeout(id);
  }, [toasts]);

  // Close popover on outside click
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const iconFor = (t: TradeAlertEvent['type']) => {
    if (t === 'stoploss') return <ShieldAlert className="h-4 w-4 text-red-500 shrink-0" />;
    if (t === 'entry') return <TrendingUp className="h-4 w-4 text-sky-500 shrink-0" />;
    return <Target className="h-4 w-4 text-emerald-500 shrink-0" />;
  };

  return (
    <>
      <div className="relative" ref={panelRef}>
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            if (!open && unreadCount > 0) markAllRead();
          }}
          aria-label="Trade Alerts"
          title="Watchlist Trade Alerts (Entry, Stop Loss, Targets)"
          className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
        >
          {unreadCount > 0 ? <BellRing className="h-4 w-4 text-amber-400 animate-bounce" /> : <Bell className="h-4 w-4" />}
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-extrabold text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/95 z-50 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200/70 px-3.5 py-2.5 dark:border-slate-800">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">Watchlist Trade Alerts</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  Entry Zone → Auto-armed Stop Loss & Profit Targets
                </div>
              </div>
              <div className="flex items-center gap-1">
                {alerts.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={markAllRead}
                      title="Mark all read"
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-sky-500 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={clearAll}
                      title="Clear history"
                      className="rounded-lg p-1 text-slate-400 hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-800/70">
              {alerts.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-400">
                  No alerts triggered yet. Add stocks to your{' '}
                  <Link to="/watchlist" onClick={() => setOpen(false)} className="text-sky-500 font-semibold hover:underline">
                    Watchlist
                  </Link>{' '}
                  — alerts fire when price hits Entry Zone, Stop Loss, Target 1, or Target 2.
                </div>
              ) : (
                alerts.map((a) => (
                  <Link
                    key={a.id}
                    to={`/stock/${encodeURIComponent(a.symbol)}`}
                    onClick={() => setOpen(false)}
                    className="flex items-start gap-2.5 px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <div className="mt-0.5">{iconFor(a.type)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{a.title}</span>
                        <span className="text-[10px] text-slate-400 shrink-0">{timeAgo(a.ts)}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">{a.message}</p>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Live Floating Alert Toasts */}
      {toasts.length > 0 && (
        <div className="fixed right-3 bottom-20 lg:bottom-5 z-50 flex flex-col gap-2 w-[calc(100vw-1.5rem)] max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={cn(
                'flex items-start gap-2.5 rounded-2xl border p-3 shadow-2xl backdrop-blur-xl',
                t.type === 'stoploss'
                  ? 'border-red-500/40 bg-red-950/90 text-red-50'
                  : t.type === 'entry'
                    ? 'border-sky-500/40 bg-slate-900/95 text-slate-50'
                    : 'border-emerald-500/40 bg-emerald-950/90 text-emerald-50',
              )}
            >
              <div className="mt-0.5">{iconFor(t.type)}</div>
              <Link
                to={`/stock/${encodeURIComponent(t.symbol)}`}
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="min-w-0 flex-1"
              >
                <div className="text-xs font-extrabold">{t.title}</div>
                <p className="mt-0.5 text-[11px] opacity-90 leading-snug">{t.message}</p>
              </Link>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="rounded-lg p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
