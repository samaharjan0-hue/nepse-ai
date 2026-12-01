import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart2,
  ExternalLink,
  Flame,
  Newspaper,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useIndexHistory, useMarket, useNews, useSignals } from '../api/hooks';
import type { StockQuote } from '../api/types';
import { IndexAreaChart } from '../components/charts/IndexAreaChart';
import { ActionBadge, Card, ErrorCard, RangeBar, SentimentPill, Skeleton } from '../components/ui';
import { changeColor, cn, compact, compactNp, fmt, pct, rs, signed, timeAgo } from '../lib/format';

type MoverTab = 'gainers' | 'losers' | 'turnover';

function StockMiniRow({ q }: { q: StockQuote }) {
  return (
    <Link
      to={`/stock/${encodeURIComponent(q.symbol)}`}
      className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-bold text-sm text-slate-900 dark:text-white">{q.symbol}</span>
          {q.sector && (
            <span className="hidden sm:inline truncate max-w-[140px] rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              {q.sector}
            </span>
          )}
        </div>
        <p className="truncate text-xs text-slate-500 dark:text-slate-400">{q.name}</p>
      </div>
      <div className="shrink-0 text-right tabular-nums">
        <div className="text-sm font-bold text-slate-900 dark:text-white">{rs(q.ltp)}</div>
        <div className={cn('text-xs font-semibold', changeColor(q.changePct))}>
          {pct(q.changePct)} · Vol {compact(q.volume)}
        </div>
      </div>
    </Link>
  );
}

export function DashboardPage() {
  const { data: market, isLoading: mLoading, isError: mError, error: mErrObj, refetch: refetchMarket } = useMarket();
  const { data: idxHist, isLoading: hLoading } = useIndexHistory(365);
  const { data: buySignals } = useSignals('BUY', 5);
  const { data: sellSignals } = useSignals('SELL', 5);
  const { data: news } = useNews({ limit: 6 });
  const [moverTab, setMoverTab] = useState<MoverTab>('gainers');

  const topSectors = useMemo(() => {
    if (!market?.sectors) return [];
    return [...market.sectors].sort((a, b) => b.turnover - a.turnover).slice(0, 8);
  }, [market?.sectors]);

  const maxSectorTurnover = Math.max(1, ...topSectors.map((s) => s.turnover));

  if (mError) {
    return (
      <div className="space-y-4">
        <ErrorCard error={mErrObj} onRetry={() => refetchMarket()} title="Could not load NEPSE market summary" />
      </div>
    );
  }

  const idx = market?.index;
  const totalScrips = (market?.advancers ?? 0) + (market?.decliners ?? 0) + (market?.unchanged ?? 0) || 1;
  const advPct = ((market?.advancers ?? 0) / totalScrips) * 100;
  const decPct = ((market?.decliners ?? 0) / totalScrips) * 100;
  const uncPct = Math.max(0, 100 - advPct - decPct);

  const movers =
    moverTab === 'gainers'
      ? market?.topGainers ?? []
      : moverTab === 'losers'
        ? market?.topLosers ?? []
        : market?.topTurnover ?? [];

  return (
    <div className="space-y-5">
      {/* Row 1: NEPSE Index Hero + Sentiment */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {mLoading || !idx ? (
            <div className="space-y-3">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-10 w-56" />
              <Skeleton className="h-56 w-full" />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <span>NEPSE Composite Index</span>
                    <span className="text-[11px] font-normal normal-case text-slate-400">
                      · {timeAgo(market.asOf)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-3">
                    <span className="text-3xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white sm:text-4xl">
                      {fmt(idx.value, 2)}
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-bold tabular-nums',
                        idx.change >= 0
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-red-500/15 text-red-600 dark:text-red-400',
                      )}
                    >
                      {idx.change >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                      {signed(idx.change, 2)} ({pct(idx.changePct)})
                    </span>
                  </div>
                </div>

                {/* 52W High/Low */}
                <div className="w-full sm:w-52 rounded-xl bg-slate-100/80 p-2.5 dark:bg-slate-800/60">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">52W L: {fmt(idx.low52w, 1)}</span>
                    <span className="text-slate-500 dark:text-slate-400">H: {fmt(idx.high52w, 1)}</span>
                  </div>
                  <RangeBar low={idx.low52w} high={idx.high52w} current={idx.value} className="mt-2" />
                </div>
              </div>

              {hLoading ? (
                <Skeleton className="h-[230px] w-full" />
              ) : (
                <IndexAreaChart candles={idxHist?.candles ?? []} height={230} />
              )}
            </div>
          )}
        </Card>

        {/* Market Sentiment Card */}
        <Card className="flex flex-col justify-between">
          {mLoading || !market ? (
            <div className="space-y-3">
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Market Sentiment
                </h2>
                <SentimentPill sentiment={market.sentiment.label} />
              </div>

              <div>
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {signed(market.sentiment.score, 0)}
                    <span className="ml-1 text-xs font-medium text-slate-400">/ 100</span>
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Breadth & Momentum</span>
                </div>
                <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500">
                  <div
                    className="absolute top-1/2 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow ring-2 ring-slate-900"
                    style={{ left: `${Math.max(2, Math.min(98, (market.sentiment.score + 100) / 2))}%` }}
                  />
                </div>
              </div>

              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                {market.sentiment.reasons.map((r, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
                    <span className="leading-relaxed">{r}</span>
                  </li>
                ))}
              </ul>

              {/* Market Breadth Bar */}
              <div className="border-t border-slate-200/70 pt-3.5 dark:border-slate-800/70">
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold tabular-nums">
                  <span className="text-up">▲ {market.advancers} Adv</span>
                  <span className="text-slate-400">● {market.unchanged} Unch</span>
                  <span className="text-down">▼ {market.decliners} Dec</span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div className="bg-emerald-500 transition-all" style={{ width: `${advPct}%` }} />
                  <div className="bg-slate-400/70 transition-all" style={{ width: `${uncPct}%` }} />
                  <div className="bg-red-500 transition-all" style={{ width: `${decPct}%` }} />
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Row 2: Market Stats Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {mLoading || !market
          ? Array.from({ length: 6 }).map((_, i) => (
              <Card key={i} className="p-3.5">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="mt-2 h-6 w-24" />
              </Card>
            ))
          : [
              { label: 'Total Turnover', value: compactNp(market.turnover, 'Rs. ') },
              { label: 'Shares Traded', value: compactNp(market.volume) },
              { label: 'Transactions', value: fmt(market.transactions, 0) },
              { label: 'Scrips Traded', value: fmt(market.scripsTraded, 0) },
              { label: 'Market Cap', value: compactNp(market.marketCap, 'Rs. ') },
              { label: 'Float Cap', value: compactNp(market.floatCap, 'Rs. ') },
            ].map((stat) => (
              <Card key={stat.label} className="p-3.5 sm:p-4">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{stat.label}</div>
                <div className="mt-1 text-base font-bold tabular-nums text-slate-900 dark:text-white sm:text-lg truncate">
                  {stat.value}
                </div>
              </Card>
            ))}
      </div>

      {/* Row 3: AI Top Picks (Top BUY & Top SELL) */}
      <Card>
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/15 text-sky-500">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">AI Top Picks</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Highest-conviction BUY & SELL calls ranked by AI score
              </p>
            </div>
          </div>
          <Link
            to="/signals"
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
          >
            All Signals <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Top BUYs */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="h-4 w-4" /> Top BUY Opportunities
            </div>
            {(buySignals?.items ?? []).slice(0, 4).length > 0 ? (
              (buySignals?.items ?? []).slice(0, 4).map((item) => (
                <Link
                  key={item.symbol}
                  to={`/stock/${encodeURIComponent(item.symbol)}`}
                  className="block rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 transition-all hover:border-emerald-500/45 hover:bg-emerald-500/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">{item.symbol}</span>
                      <ActionBadge action={item.action} size="xs" />
                      <span className="text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        +{Math.round(item.score)}
                      </span>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{rs(item.ltp)}</span>
                      <span className={cn('ml-1.5 text-[11px] font-semibold', changeColor(item.changePct))}>
                        {pct(item.changePct)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 line-clamp-1 text-xs text-slate-600 dark:text-slate-400">{item.topReason}</p>
                </Link>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-400 dark:border-slate-800">
                No strong BUY signals available yet.
              </div>
            )}
          </div>

          {/* Top SELLs */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
              <TrendingDown className="h-4 w-4" /> Top SELL Alerts
            </div>
            {(sellSignals?.items ?? []).slice(0, 4).length > 0 ? (
              (sellSignals?.items ?? []).slice(0, 4).map((item) => (
                <Link
                  key={item.symbol}
                  to={`/stock/${encodeURIComponent(item.symbol)}`}
                  className="block rounded-xl border border-red-500/20 bg-red-500/5 p-3 transition-all hover:border-red-500/45 hover:bg-red-500/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">{item.symbol}</span>
                      <ActionBadge action={item.action} size="xs" />
                      <span className="text-xs font-bold tabular-nums text-red-500">{Math.round(item.score)}</span>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{rs(item.ltp)}</span>
                      <span className={cn('ml-1.5 text-[11px] font-semibold', changeColor(item.changePct))}>
                        {pct(item.changePct)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 line-clamp-1 text-xs text-slate-600 dark:text-slate-400">{item.topReason}</p>
                </Link>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-400 dark:border-slate-800">
                No strong SELL signals available yet.
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Row 4: Top Movers + Sector Turnover */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Top Gainers / Losers / Turnover */}
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-500" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Market Movers</h2>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800/80">
              {(
                [
                  ['gainers', 'Gainers'],
                  ['losers', 'Losers'],
                  ['turnover', 'Turnover'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMoverTab(key)}
                  className={cn(
                    'rounded-lg px-2.5 py-1 font-semibold transition-all cursor-pointer',
                    moverTab === key
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {mLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : movers.length > 0 ? (
            <div className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
              {movers.slice(0, 8).map((q) => (
                <StockMiniRow key={q.symbol} q={q} />
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-xs text-slate-400">No movers data available</p>
          )}
        </Card>

        {/* Sector Turnover Horizontal Bars */}
        <Card>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart2 className="h-4 w-4 text-sky-500" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Sector Turnover</h2>
            </div>
            <Link to="/markets" className="text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400">
              Explore Markets →
            </Link>
          </div>

          {mLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 7 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : topSectors.length > 0 ? (
            <div className="space-y-3">
              {topSectors.map((sec) => {
                const w = Math.max(4, (sec.turnover / maxSectorTurnover) * 100);
                return (
                  <div key={sec.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-slate-700 dark:text-slate-200">{sec.name}</span>
                      <span className="shrink-0 tabular-nums font-bold text-slate-900 dark:text-white">
                        {compactNp(sec.turnover, 'Rs. ')}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all"
                        style={{ width: `${w}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="py-8 text-center text-xs text-slate-400">No sector breakdown available</p>
          )}
        </Card>
      </div>

      {/* Row 5: Latest News Strip */}
      <Card>
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-sky-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Latest NEPSE News</h2>
          </div>
          <Link to="/news" className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400">
            All News <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(news ?? []).slice(0, 6).map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition-all hover:border-sky-500/40 hover:bg-white dark:border-slate-800/80 dark:bg-slate-900/50 dark:hover:bg-slate-800/70"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-sky-600 dark:text-sky-400">{item.source}</span>
                  <span className="text-slate-400">{timeAgo(item.publishedAt)}</span>
                </div>
                <h3 className="mt-1.5 line-clamp-2 text-sm font-bold text-slate-900 group-hover:text-sky-600 dark:text-white dark:group-hover:text-sky-400">
                  {item.title}
                </h3>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <SentimentPill sentiment={item.sentiment} />
                <ExternalLink className="h-3.5 w-3.5 text-slate-400 group-hover:text-sky-500" />
              </div>
            </a>
          ))}
        </div>
      </Card>
    </div>
  );
}
