import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, RefreshCw, Settings, Star } from 'lucide-react';
import type { Action } from '../api/types';
import { actionTone, cn, isNum } from '../lib/format';
import { useWatchlist } from '../lib/storage';

export function Card({
  children,
  className,
  padding = true,
}: {
  children: ReactNode;
  className?: string;
  padding?: boolean;
}) {
  return <div className={cn('glass-card', padding && 'p-4 sm:p-5', className)}>{children}</div>;
}

export function ActionBadge({
  action,
  size = 'sm',
  className,
}: {
  action: Action;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const tone = actionTone(action);
  const isStrong = action.startsWith('STRONG');

  const colorClasses =
    tone === 'up'
      ? isStrong
        ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/30 ring-1 ring-emerald-400/50'
        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/30'
      : tone === 'down'
        ? isStrong
          ? 'bg-red-500 text-white shadow-sm shadow-red-500/30 ring-1 ring-red-400/50'
          : 'bg-red-500/15 text-red-600 dark:text-red-400 ring-1 ring-red-500/30'
        : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 ring-1 ring-amber-500/30';

  const sizeClasses = {
    xs: 'px-1.5 py-0.5 text-[10px] tracking-wide',
    sm: 'px-2.5 py-0.5 text-xs tracking-wide',
    md: 'px-3 py-1 text-xs sm:text-sm tracking-wide',
    lg: 'px-4 py-1.5 text-sm sm:text-base tracking-wider',
  }[size];

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-full font-bold whitespace-nowrap uppercase',
        colorClasses,
        sizeClasses,
        className,
      )}
    >
      {action}
    </span>
  );
}

export function SentimentPill({
  sentiment,
  className,
}: {
  sentiment: 'Bullish' | 'Bearish' | 'Neutral' | 'positive' | 'negative' | 'neutral';
  className?: string;
}) {
  const s = sentiment.toLowerCase();
  const cls =
    s === 'bullish' || s === 'positive'
      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-emerald-500/30'
      : s === 'bearish' || s === 'negative'
        ? 'bg-red-500/15 text-red-600 dark:text-red-400 ring-red-500/30'
        : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 ring-amber-500/30';

  const label = sentiment.charAt(0).toUpperCase() + sentiment.slice(1);
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1', cls, className)}>
      {label}
    </span>
  );
}

export function RangeBar({
  low,
  high,
  current,
  className,
}: {
  low: number | null | undefined;
  high: number | null | undefined;
  current: number | null | undefined;
  className?: string;
}) {
  if (!isNum(low) || !isNum(high) || !isNum(current) || high <= low) {
    return <span className="text-xs text-slate-400">—</span>;
  }
  const pct = Math.max(0, Math.min(100, ((current - low) / (high - low)) * 100));
  return (
    <div className={cn('relative h-1.5 w-full min-w-[68px] rounded-full bg-slate-200 dark:bg-slate-800', className)}>
      <div
        className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500 opacity-75"
        style={{ width: `${pct}%` }}
      />
      <div
        className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-sky-500 shadow dark:border-slate-900 dark:bg-sky-400"
        style={{ left: `${pct}%` }}
      />
    </div>
  );
}

export function WatchButton({
  symbol,
  size = 'sm',
  showLabel = false,
}: {
  symbol: string;
  size?: 'sm' | 'md';
  showLabel?: boolean;
}) {
  const { has, toggle } = useWatchlist();
  const active = has(symbol);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(symbol);
      }}
      title={active ? `Remove ${symbol} from Watchlist` : `Add ${symbol} to Watchlist`}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xl border transition-all cursor-pointer',
        size === 'sm' ? 'p-1.5' : 'px-3 py-2 text-sm font-medium',
        active
          ? 'border-amber-400/50 bg-amber-500/15 text-amber-500 hover:bg-amber-500/25'
          : 'border-slate-200 bg-white/60 text-slate-500 hover:text-amber-500 dark:border-slate-700/80 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:text-amber-400',
      )}
    >
      <Star className={cn(size === 'sm' ? 'h-4 w-4' : 'h-4 w-4', active && 'fill-amber-400 text-amber-400')} />
      {showLabel && <span>{active ? 'Watching' : 'Watch'}</span>}
    </button>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-slate-200/80 dark:bg-slate-800/80', className)} />;
}

export function ErrorCard({
  error,
  onRetry,
  title = 'Unable to load data',
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  const message = error instanceof Error ? error.message : 'Cannot reach the NEPSE AI server.';
  return (
    <Card className="border-red-500/30 bg-red-500/5">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-500">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white">{title}</h3>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{message}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
              If you are using the Android app or a remote server, verify the API URL in Settings.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          )}
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Settings className="h-3.5 w-3.5" />
            Open Settings
          </Link>
        </div>
      </div>
    </Card>
  );
}

export function PageHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}
