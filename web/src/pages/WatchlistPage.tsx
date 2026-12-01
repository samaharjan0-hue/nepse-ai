import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Pencil,
  Plus,
  RotateCcw,
  ShieldAlert,
  Star,
  Target,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { useStocks } from '../api/hooks';
import { TradePlanEditor } from '../components/TradePlanEditor';
import { ActionBadge, Card, ErrorCard, PageHeader, RangeBar, Skeleton } from '../components/ui';
import { changeColor, cn, compact, fmt, pct, rs, timeAgo } from '../lib/format';
import { useWatchlist } from '../lib/storage';
import {
  markPlanEntered,
  resetPlanToAi,
  saveCustomPlan,
  statusLabel,
  syncAiPlan,
  useTradeAlerts,
  useTradePlans,
} from '../lib/tradePlans';

const SUGGESTED = ['NABIL', 'NICA', 'NTC', 'UPPER', 'SHIVM', 'NLIC', 'HIDCL', 'GBIME'];

function pctFrom(ref: number, target: number): string {
  if (!ref || !Number.isFinite(ref)) return '';
  const p = ((target - ref) / ref) * 100;
  return `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`;
}

export function WatchlistPage() {
  const { symbols, add, remove } = useWatchlist();
  const { data: stocks = [], isLoading, isError, error, refetch } = useStocks();
  const plans = useTradePlans();
  const { alerts } = useTradeAlerts();

  const [editingSym, setEditingSym] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  // Fetch predictions for watched stocks so Entry Zone, SL, Target 1 & Target 2 are populated
  const predQueries = useQueries({
    queries: symbols.map((sym) => ({
      queryKey: ['prediction', sym],
      queryFn: () => api.prediction(sym),
      staleTime: 5 * 60_000,
    })),
  });

  const predMap = useMemo(() => {
    const m = new Map<string, (typeof predQueries)[number]['data']>();
    predQueries.forEach((q, i) => {
      if (q.data) m.set(symbols[i], q.data);
    });
    return m;
  }, [predQueries, symbols]);

  useEffect(() => {
    for (const q of predQueries) {
      if (q.data?.tradePlan) {
        syncAiPlan(q.data.symbol, q.data.tradePlan, q.data.action, true);
      }
    }
  }, [predQueries]);

  const stockMap = useMemo(() => new Map(stocks.map((s) => [s.symbol.toUpperCase(), s])), [stocks]);

  const rows = useMemo(
    () =>
      symbols.map((sym) => ({
        symbol: sym,
        stock: stockMap.get(sym) ?? null,
        plan: plans[sym] ?? null,
        pred: predMap.get(sym) ?? null,
      })),
    [symbols, stockMap, plans, predMap],
  );

  const requestNotif = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const res = await Notification.requestPermission();
      setNotifPerm(res);
    } catch {
      /* ignore */
    }
  };

  const activeAlertsCount = rows.filter((r) => r.plan?.alertsEnabled).length;
  const enteredCount = rows.filter((r) => r.plan && r.plan.status !== 'waiting_entry').length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="My Watchlist & Trade Alerts"
        subtitle={`${symbols.length} watched · ${activeAlertsCount} alert-armed · ${enteredCount} active after Entry Zone`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            {notifPerm !== 'unsupported' && notifPerm !== 'granted' && (
              <button
                type="button"
                onClick={requestNotif}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-600 hover:bg-amber-500/25 dark:text-amber-400 cursor-pointer"
              >
                <BellRing className="h-3.5 w-3.5" /> Enable Device Alerts
              </button>
            )}
            <Link
              to="/markets"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-400"
            >
              <Plus className="h-4 w-4" /> Browse Stocks
            </Link>
          </div>
        }
      />

      {/* How Entry -> Auto-Adjust SL & Profit Target Alerts work */}
      {symbols.length > 0 && (
        <Card className="border-sky-500/25 bg-gradient-to-r from-sky-500/10 via-transparent to-emerald-500/10 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-start gap-2.5">
              <Target className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
              <div className="text-slate-700 dark:text-slate-300">
                <strong className="text-slate-900 dark:text-white">Auto-Adjusting Entry → Exit Alerts:</strong>{' '}
                When a watched stock reaches its <strong>Entry Zone</strong>, NEPSE AI locks the entry price,
                auto-adjusts &amp; arms <strong>Stop Loss</strong>, <strong>Target 1 (Profit Exit)</strong>, and{' '}
                <strong>Target 2 (Full Profit)</strong>. Once Target 1 hits, Stop Loss automatically trails to{' '}
                <strong>breakeven</strong>.
              </div>
            </div>
            {notifPerm === 'granted' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-500">
                <Bell className="h-3 w-3" /> Device Notifications ON
              </span>
            )}
          </div>
        </Card>
      )}

      {isError && <ErrorCard error={error} onRetry={() => refetch()} title="Could not refresh watchlist quotes" />}

      {symbols.length === 0 ? (
        <Card className="py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
            <Star className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-white">Your watchlist is empty</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Star any NEPSE stock to track Entry Zone, Stop Loss, Target 1 &amp; Target 2 profit exits with automatic
            alerts when price reaches your entry zone.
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
        <div className="grid gap-3 md:grid-cols-2">
          {symbols.map((s) => (
            <Card key={s}>
              <Skeleton className="h-44 w-full" />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map(({ symbol, stock, plan, pred }) => {
            const badge = plan ? statusLabel(plan.status) : null;
            const refEntry = plan ? plan.entryFillPrice ?? (plan.entryLow + plan.entryHigh) / 2 : 0;

            return (
              <Card key={symbol} className="group flex flex-col justify-between gap-3 hover:border-sky-500/40">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/stock/${encodeURIComponent(symbol)}`} className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-extrabold text-slate-900 group-hover:text-sky-500 dark:text-white">
                        {symbol}
                      </span>
                      {(stock?.signal?.action || pred?.action) && (
                        <ActionBadge action={(stock?.signal?.action ?? pred?.action)!} size="xs" />
                      )}
                      {badge && (
                        <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold ring-1', badge.tone)}>
                          {badge.text}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {stock?.name ?? 'Loading company info…'}
                    </p>
                  </Link>

                  <div className="flex items-center gap-1">
                    {plan && (
                      <button
                        type="button"
                        onClick={() => saveCustomPlan(symbol, { alertsEnabled: !plan.alertsEnabled })}
                        title={plan.alertsEnabled ? 'Alerts ON (click to pause)' : 'Alerts paused (click to enable)'}
                        className={cn(
                          'rounded-lg p-1.5 cursor-pointer',
                          plan.alertsEnabled
                            ? 'bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25'
                            : 'text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800',
                        )}
                      >
                        {plan.alertsEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => remove(symbol)}
                      title={`Remove ${symbol}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Live Quote + 52W Bar */}
                {stock && (
                  <Link to={`/stock/${encodeURIComponent(symbol)}`} className="block space-y-2">
                    <div className="flex items-baseline justify-between tabular-nums">
                      <span className="text-xl font-extrabold text-slate-900 dark:text-white">{rs(stock.ltp)}</span>
                      <span className={cn('text-sm font-bold', changeColor(stock.changePct))}>
                        {pct(stock.changePct)} ({stock.change > 0 ? `+${fmt(stock.change)}` : fmt(stock.change)})
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] tabular-nums text-slate-400">
                        <span>52W L: {fmt(stock.low52w, 0)}</span>
                        <span>Vol: {compact(stock.volume)}</span>
                        <span>H: {fmt(stock.high52w, 0)}</span>
                      </div>
                      <RangeBar low={stock.low52w} high={stock.high52w} current={stock.ltp} />
                    </div>
                  </Link>
                )}

                {/* Entry Zone / Stop Loss / Target 1 / Target 2 Box */}
                {plan ? (
                  <div className="space-y-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800/70">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] tabular-nums">
                      <div className="rounded-lg bg-sky-500/10 border border-sky-500/20 px-2 py-1.5">
                        <div className="text-[9px] font-bold uppercase text-sky-600 dark:text-sky-400">
                          {plan.entryFillPrice != null ? 'Entered @' : 'Entry Zone'}
                        </div>
                        <div className="font-extrabold text-slate-900 dark:text-white">
                          {plan.entryFillPrice != null
                            ? rs(plan.entryFillPrice)
                            : `${fmt(plan.entryLow, 0)}–${fmt(plan.entryHigh, 0)}`}
                        </div>
                      </div>
                      <div className="rounded-lg bg-red-500/10 border border-red-500/20 px-2 py-1.5">
                        <div className="text-[9px] font-bold uppercase text-red-500">
                          {plan.slTrailedToBreakeven ? 'Trail SL (BE)' : 'Stop Loss'}
                        </div>
                        <div className="font-extrabold text-red-500">
                          {fmt(plan.stopLoss)}{' '}
                          <span className="text-[9px] opacity-80">{pctFrom(refEntry, plan.stopLoss)}</span>
                        </div>
                      </div>
                      <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-2 py-1.5">
                        <div className="text-[9px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                          T1 Profit
                        </div>
                        <div className="font-extrabold text-emerald-600 dark:text-emerald-400">
                          {fmt(plan.target1)}{' '}
                          <span className="text-[9px] opacity-80">{pctFrom(refEntry, plan.target1)}</span>
                        </div>
                      </div>
                      <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/30 px-2 py-1.5">
                        <div className="text-[9px] font-bold uppercase text-emerald-500">T2 Profit</div>
                        <div className="font-extrabold text-emerald-500">
                          {fmt(plan.target2)}{' '}
                          <span className="text-[9px] opacity-80">{pctFrom(refEntry, plan.target2)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingSym(editingSym === symbol ? null : symbol)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" /> Alter Levels
                        </button>
                        {plan.status === 'waiting_entry' && stock?.ltp ? (
                          <button
                            type="button"
                            onClick={() => markPlanEntered(symbol, stock.ltp)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2 py-1 text-[11px] font-bold text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-400 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Mark Entered
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (pred?.tradePlan) resetPlanToAi(symbol, pred.tradePlan, pred.action);
                              else saveCustomPlan(symbol, { status: 'waiting_entry', entryFillPrice: null });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" /> Reset
                          </button>
                        )}
                      </div>
                      <Link
                        to={`/stock/${encodeURIComponent(symbol)}`}
                        className="text-[11px] font-bold text-sky-500 hover:underline"
                      >
                        Chart &amp; AI Plan →
                      </Link>
                    </div>

                    {editingSym === symbol && (
                      <TradePlanEditor
                        symbol={symbol}
                        plan={plan}
                        aiPlan={pred?.tradePlan}
                        action={pred?.action}
                        onClose={() => setEditingSym(null)}
                      />
                    )}
                  </div>
                ) : (
                  <div className="border-t border-slate-200/70 pt-2 text-[11px] text-slate-400 dark:border-slate-800/70">
                    Loading AI Entry Zone, Stop Loss &amp; Profit Targets…
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Recent Triggered Alerts History */}
      {alerts.length > 0 && (
        <Card>
          <div className="mb-3 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Recent Triggered Alerts</h2>
          </div>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {alerts.slice(0, 8).map((a) => (
              <Link
                key={a.id}
                to={`/stock/${encodeURIComponent(a.symbol)}`}
                className="flex items-start justify-between gap-3 py-2.5 text-xs hover:bg-slate-100/50 dark:hover:bg-slate-800/40 rounded-lg px-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white">{a.title}</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{a.message}</p>
                </div>
                <span className="shrink-0 text-[10px] text-slate-400">{timeAgo(a.ts)}</span>
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
