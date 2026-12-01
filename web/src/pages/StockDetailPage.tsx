import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Calendar,
  ExternalLink,
  Newspaper,
} from 'lucide-react';
import { useNews, usePrediction, useStock, useStockHistory } from '../api/hooks';
import { StockPriceChart, type ChartTradeOverlay } from '../components/charts/StockPriceChart';
import { PredictionPanel } from '../components/PredictionPanel';
import { Card, ErrorCard, RangeBar, SentimentPill, Skeleton, WatchButton } from '../components/ui';
import { changeColor, cn, compactNp, dateStr, fmt, pct, rs, signed, timeAgo } from '../lib/format';
import { useWatchlist } from '../lib/storage';
import {
  markPlanEntered,
  resetPlanToAi,
  saveCustomPlan,
  sideFromAction,
  syncAiPlan,
  useTradePlans,
} from '../lib/tradePlans';

const RANGES = [
  { label: '1M', days: 30 },
  { label: '3M', days: 90 },
  { label: '6M', days: 180 },
  { label: '1Y', days: 365 },
] as const;

export function StockDetailPage() {
  const { symbol = '' } = useParams();
  const sym = symbol.toUpperCase();
  const [days, setDays] = useState<number>(180);

  const { data: detail, isLoading: dLoading, isError: dError, error: dErr, refetch: refetchDetail } = useStock(sym);
  const { data: history, isLoading: hLoading } = useStockHistory(sym, days);
  const { data: prediction, isLoading: pLoading, isError: pError, error: pErr, refetch: refetchPred } = usePrediction(sym);
  const { data: companyNews = [] } = useNews({ symbol: sym, limit: 10 });

  const { has: isWatchedFn, add: addWatch } = useWatchlist();
  const plans = useTradePlans();
  const isWatched = isWatchedFn(sym);
  const savedPlan = plans[sym];

  // Auto-sync AI trade plan for watched stocks when prediction arrives
  useEffect(() => {
    if (isWatched && prediction?.tradePlan) {
      syncAiPlan(sym, prediction.tradePlan, prediction.action, true);
    }
  }, [isWatched, sym, prediction]);

  const tradeOverlay: ChartTradeOverlay | null = useMemo(() => {
    if (savedPlan) {
      return {
        symbol: sym,
        side: savedPlan.side,
        entryLow: savedPlan.entryLow,
        entryHigh: savedPlan.entryHigh,
        stopLoss: savedPlan.stopLoss,
        target1: savedPlan.target1,
        target2: savedPlan.target2,
        status: savedPlan.status,
        entryFillPrice: savedPlan.entryFillPrice,
        slTrailedToBreakeven: savedPlan.slTrailedToBreakeven,
        isWatched,
        alertsEnabled: savedPlan.alertsEnabled,
        isCustom: savedPlan.isCustom,
      };
    }
    if (prediction?.tradePlan) {
      const tp = prediction.tradePlan;
      return {
        symbol: sym,
        side: sideFromAction(prediction.action),
        entryLow: tp.entryLow,
        entryHigh: tp.entryHigh,
        stopLoss: tp.stopLoss,
        target1: tp.target1,
        target2: tp.target2,
        status: 'waiting_entry',
        entryFillPrice: null,
        slTrailedToBreakeven: false,
        isWatched,
        alertsEnabled: false,
        isCustom: false,
      };
    }
    return null;
  }, [savedPlan, prediction, sym, isWatched]);

  const handleToggleWatchAlert = () => {
    if (!isWatched) {
      addWatch(sym);
      if (prediction?.tradePlan) syncAiPlan(sym, prediction.tradePlan, prediction.action, true);
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      return;
    }
    if (!savedPlan && prediction?.tradePlan) {
      syncAiPlan(sym, prediction.tradePlan, prediction.action, true);
    } else if (savedPlan) {
      saveCustomPlan(sym, { alertsEnabled: !savedPlan.alertsEnabled });
    }
  };

  const handleMarkEntered = (price: number) => {
    if (!isWatched) addWatch(sym);
    if (!savedPlan && prediction?.tradePlan) {
      syncAiPlan(sym, prediction.tradePlan, prediction.action, true);
    }
    markPlanEntered(sym, price);
  };

  const handleResetPlan = () => {
    if (prediction?.tradePlan) {
      resetPlanToAi(sym, prediction.tradePlan, prediction.action);
    } else if (savedPlan) {
      saveCustomPlan(sym, { status: 'waiting_entry', entryFillPrice: null });
    }
  };

  if (dError) {
    return (
      <div className="space-y-4">
        <Link to="/markets" className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-500 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Markets
        </Link>
        <ErrorCard error={dErr} onRetry={() => refetchDetail()} title={`Could not load stock "${sym}"`} />
      </div>
    );
  }

  const q = detail?.quote;
  const f = detail?.fundamentals;
  const s52 = detail?.stats52w;

  return (
    <div className="space-y-5">
      {/* Breadcrumb */}
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/markets"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-sky-500 dark:text-slate-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Markets
        </Link>
      </div>

      {/* Header Card */}
      <Card>
        {dLoading || !q ? (
          <div className="space-y-3">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                    {q.symbol}
                  </h1>
                  {(q.sector || f?.sector) && (
                    <span className="rounded-lg bg-sky-500/10 px-2.5 py-0.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
                      {q.sector || f?.sector}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{q.name}</p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3">
                <div className="sm:text-right tabular-nums">
                  <div className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                    {rs(q.ltp)}
                  </div>
                  <div
                    className={cn(
                      'inline-flex items-center gap-1 text-sm font-bold',
                      changeColor(q.change),
                    )}
                  >
                    {q.change >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                    {signed(q.change)} ({pct(q.changePct)})
                  </div>
                </div>
                <WatchButton symbol={q.symbol} size="md" showLabel />
              </div>
            </div>

            {/* Day OHLCV strip */}
            <div className="grid grid-cols-2 gap-2 border-t border-slate-200/70 pt-3.5 text-xs sm:grid-cols-3 lg:grid-cols-6 dark:border-slate-800/70">
              {[
                ['Open', rs(q.open)],
                ['Day High', rs(q.high)],
                ['Day Low', rs(q.low)],
                ['Prev Close', rs(q.prevClose)],
                ['Volume', fmt(q.volume, 0)],
                ['Turnover', q.turnover != null ? compactNp(q.turnover, 'Rs. ') : '—'],
              ].map(([label, val]) => (
                <div key={label} className="rounded-xl bg-slate-100/70 px-3 py-2 dark:bg-slate-800/50">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
                  <div className="mt-0.5 font-bold tabular-nums text-slate-900 dark:text-white">{val}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Price & Indicators Chart */}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Price & Technical Chart</h2>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800/80">
            {RANGES.map((r) => (
              <button
                key={r.label}
                type="button"
                onClick={() => setDays(r.days)}
                className={cn(
                  'rounded-lg px-3 py-1 font-bold transition-all cursor-pointer',
                  days === r.days
                    ? 'bg-white text-sky-600 shadow-sm dark:bg-slate-700 dark:text-sky-400'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
        {hLoading && !history ? (
          <Skeleton className="h-[460px] w-full" />
        ) : history ? (
          <StockPriceChart
            history={history}
            tradeOverlay={tradeOverlay}
            aiPlan={prediction?.tradePlan}
            action={prediction?.action}
            onToggleWatchAlert={handleToggleWatchAlert}
            onMarkEntered={handleMarkEntered}
            onResetPlan={handleResetPlan}
          />
        ) : (
          <p className="py-10 text-center text-xs text-slate-400">Chart data unavailable</p>
        )}
      </Card>

      {/* AI Prediction Panel (Star Feature) */}
      <section>
        {pLoading ? (
          <Card className="space-y-4">
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-24 w-full" />
            <div className="grid gap-4 lg:grid-cols-2">
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-44 w-full" />
            </div>
          </Card>
        ) : pError ? (
          <ErrorCard error={pErr} onRetry={() => refetchPred()} title="AI prediction unavailable" />
        ) : prediction ? (
          <PredictionPanel prediction={prediction} />
        ) : null}
      </section>

      {/* 52-Week Stats + Fundamentals */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* 52-Week Stats */}
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-sky-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">52-Week Performance</h2>
          </div>

          {dLoading || !s52 || !q ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-100/80 p-3.5 dark:bg-slate-800/50">
                <div className="flex items-center justify-between text-xs">
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">52W Low</div>
                    <div className="font-bold tabular-nums text-red-500">{rs(s52.low)}</div>
                    <div className="text-[10px] text-slate-400">{dateStr(s52.lowDate)}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-[10px] uppercase text-slate-500">Range Pos</div>
                    <div className="font-bold tabular-nums text-sky-500">{Math.round(s52.positionPct)}%</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase text-slate-500">52W High</div>
                    <div className="font-bold tabular-nums text-emerald-500">{rs(s52.high)}</div>
                    <div className="text-[10px] text-slate-400">{dateStr(s52.highDate)}</div>
                  </div>
                </div>
                <RangeBar low={s52.low} high={s52.high} current={q.ltp} className="mt-3" />
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl border border-slate-200/70 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">52W Return</div>
                  <div className={cn('mt-1 text-base font-extrabold tabular-nums', changeColor(s52.changePct))}>
                    {pct(s52.changePct)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/70 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Volatility (Ann.)</div>
                  <div className="mt-1 text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {s52.volatilityPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/70 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Avg Volume</div>
                  <div className="mt-1 text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {compactNp(s52.avgVolume)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* Fundamentals Card */}
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <Building2 className="h-4 w-4 text-sky-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Fundamentals</h2>
          </div>

          {dLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : !f ? (
            <p className="py-8 text-center text-xs text-slate-400">Fundamental ratios not available for {sym}.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 text-xs">
              {[
                ['EPS', f.eps != null ? rs(f.eps) : '—', f.epsPeriod],
                ['P/E Ratio', f.pe != null ? `${fmt(f.pe, 2)}x` : '—', null],
                ['Book Value', f.bookValue != null ? rs(f.bookValue) : '—', null],
                ['PBV', f.pbv != null ? `${fmt(f.pbv, 2)}x` : '—', null],
                ['Dividend', f.dividendPct != null ? `${fmt(f.dividendPct, 2)}%` : '—', f.dividendPeriod],
                ['Market Cap', f.marketCap != null ? compactNp(f.marketCap, 'Rs. ') : '—', null],
                ['Shares Out.', f.sharesOutstanding != null ? compactNp(f.sharesOutstanding) : '—', null],
                ['1Y Yield', f.oneYearYield != null ? pct(f.oneYearYield) : '—', null],
                ['120d / 180d Avg', f.avg120 != null || f.avg180 != null ? `${fmt(f.avg120, 0)} / ${fmt(f.avg180, 0)}` : '—', null],
              ].map(([label, value, sub]) => (
                <div key={String(label)} className="rounded-xl bg-slate-100/70 p-2.5 dark:bg-slate-800/50">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
                  <div className="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white">{value}</div>
                  {sub && <div className="text-[10px] text-slate-400 truncate">{sub}</div>}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Company News */}
      <Card>
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-sky-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{sym} News & Announcements</h2>
          </div>
          <Link to="/news" className="text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400">
            All News →
          </Link>
        </div>

        {companyNews.length > 0 ? (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {companyNews.map((n) => (
              <a
                key={n.id}
                href={n.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start justify-between gap-3 py-3 transition-colors hover:bg-slate-100/50 dark:hover:bg-slate-800/40 rounded-lg px-2"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-semibold text-sky-600 dark:text-sky-400">{n.source}</span>
                    <span className="text-slate-400">{timeAgo(n.publishedAt)}</span>
                    <SentimentPill sentiment={n.sentiment} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 group-hover:text-sky-500 dark:text-white">
                    {n.title}
                  </h3>
                  {n.summary && <p className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{n.summary}</p>}
                </div>
                <ExternalLink className="mt-1 h-4 w-4 shrink-0 text-slate-400 group-hover:text-sky-500" />
              </a>
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-xs text-slate-400">
            No recent company-specific articles mentioning {sym}.
          </p>
        )}
      </Card>
    </div>
  );
}
