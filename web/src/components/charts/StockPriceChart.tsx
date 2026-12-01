import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type AutoscaleInfo,
  type Time,
} from 'lightweight-charts';
import { Bell, BellOff, CheckCircle2, Pencil, RotateCcw, ShieldAlert, Target } from 'lucide-react';
import type { Action, Candle, StockHistory, TradePlan } from '../../api/types';
import { cn, compact, fmt, rs } from '../../lib/format';
import { useTheme } from '../../lib/storage';
import { statusLabel, type TrackedTradePlan, type TradeStatus } from '../../lib/tradePlans';
import { TradePlanEditor } from '../TradePlanEditor';

type OverlayKey = 'sma20' | 'sma50' | 'sma200' | 'bb';

const OVERLAY_META: { key: OverlayKey; label: string; color: string }[] = [
  { key: 'sma20', label: 'SMA 20', color: '#38bdf8' },
  { key: 'sma50', label: 'SMA 50', color: '#f59e0b' },
  { key: 'sma200', label: 'SMA 200', color: '#a855f7' },
  { key: 'bb', label: 'Bollinger', color: '#94a3b8' },
];

export interface ChartTradeOverlay {
  symbol: string;
  side: 'BUY' | 'SELL';
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  target1: number;
  target2: number;
  status: TradeStatus;
  entryFillPrice: number | null;
  slTrailedToBreakeven?: boolean;
  isWatched: boolean;
  alertsEnabled: boolean;
  isCustom: boolean;
}

interface StockPriceChartProps {
  history: StockHistory;
  tradeOverlay?: ChartTradeOverlay | null;
  aiPlan?: TradePlan | null;
  action?: Action;
  onToggleWatchAlert?: () => void;
  onMarkEntered?: (price: number) => void;
  onResetPlan?: () => void;
}

function pctFrom(ref: number, target: number): string {
  if (!ref || !Number.isFinite(ref)) return '';
  const p = ((target - ref) / ref) * 100;
  return `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`;
}

export function StockPriceChart({
  history,
  tradeOverlay,
  aiPlan,
  action,
  onToggleWatchAlert,
  onMarkEntered,
  onResetPlan,
}: StockPriceChartProps) {
  const { isDark } = useTheme();
  const [overlays, setOverlays] = useState<Record<OverlayKey, boolean>>({
    sma20: true,
    sma50: true,
    sma200: false,
    bb: false,
  });
  const [showPlan, setShowPlan] = useState(true);
  const [editingPlan, setEditingPlan] = useState(false);
  const [showRsi, setShowRsi] = useState(true);
  const [showMacd, setShowMacd] = useState(true);
  const [hovered, setHovered] = useState<Candle | null>(null);

  const mainRef = useRef<HTMLDivElement>(null);
  const rsiRef = useRef<HTMLDivElement>(null);
  const macdRef = useRef<HTMLDivElement>(null);

  // Deduplicate & keep indicator alignment intact
  const aligned = useMemo(() => {
    const byTime = new Map<string, number>();
    history.candles.forEach((c, idx) => {
      if (c.time && Number.isFinite(c.close)) byTime.set(c.time, idx);
    });
    const indices = [...byTime.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, idx]) => idx);

    const pick = (arr: (number | null)[] | undefined) => indices.map((i) => (arr ? arr[i] ?? null : null));
    return {
      candles: indices.map((i) => history.candles[i]),
      sma20: pick(history.indicators?.sma20),
      sma50: pick(history.indicators?.sma50),
      sma200: pick(history.indicators?.sma200),
      bbUpper: pick(history.indicators?.bbUpper),
      bbMiddle: pick(history.indicators?.bbMiddle),
      bbLower: pick(history.indicators?.bbLower),
      rsi14: pick(history.indicators?.rsi14),
      macd: pick(history.indicators?.macd),
      macdSignal: pick(history.indicators?.macdSignal),
      macdHist: pick(history.indicators?.macdHist),
    };
  }, [history]);

  const candleByTime = useMemo(() => {
    const m = new Map<string, Candle>();
    for (const c of aligned.candles) m.set(c.time, c);
    return m;
  }, [aligned.candles]);

  const baseChartOpts = useMemo(
    () => ({
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: isDark ? '#94a3b8' : '#64748b',
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.06)' },
        horzLines: { color: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.06)' },
      },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: {
        vertLine: { color: isDark ? 'rgba(56,189,248,0.4)' : 'rgba(14,165,233,0.4)', width: 1 as const, style: LineStyle.Dashed },
        horzLine: { color: isDark ? 'rgba(56,189,248,0.4)' : 'rgba(14,165,233,0.4)', width: 1 as const, style: LineStyle.Dashed },
      },
    }),
    [isDark],
  );

  // Main candlestick + volume + overlays + Trade Plan lines
  useEffect(() => {
    const el = mainRef.current;
    if (!el || aligned.candles.length === 0) return;

    const chart = createChart(el, { ...baseChartOpts, width: el.clientWidth, height: 350 });

    const planPrices =
      showPlan && tradeOverlay
        ? [tradeOverlay.entryLow, tradeOverlay.entryHigh, tradeOverlay.stopLoss, tradeOverlay.target1, tradeOverlay.target2].filter(
            (n) => Number.isFinite(n) && n > 0,
          )
        : [];

    // Shaded translucent Entry Zone band across the candlestick chart
    if (showPlan && tradeOverlay && tradeOverlay.entryHigh > tradeOverlay.entryLow) {
      const zoneSeries = chart.addSeries(BaselineSeries, {
        baseValue: { type: 'price', price: tradeOverlay.entryLow },
        topLineColor: 'rgba(56, 189, 248, 0.55)',
        topFillColor1: 'rgba(56, 189, 248, 0.16)',
        topFillColor2: 'rgba(56, 189, 248, 0.16)',
        bottomLineColor: 'transparent',
        bottomFillColor1: 'transparent',
        bottomFillColor2: 'transparent',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      zoneSeries.setData(
        aligned.candles.map((c) => ({
          time: c.time as Time,
          value: tradeOverlay.entryHigh,
        })),
      );
    }

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#22c55e',
      downColor: '#ef4444',
      borderVisible: false,
      wickUpColor: '#22c55e',
      wickDownColor: '#ef4444',
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null): AutoscaleInfo | null => {
        const res = original();
        if (!res?.priceRange || planPrices.length === 0) return res;
        const minP = Math.min(res.priceRange.minValue, ...planPrices);
        const maxP = Math.max(res.priceRange.maxValue, ...planPrices);
        return {
          ...res,
          priceRange: { minValue: minP, maxValue: maxP },
        };
      },
    });
    candleSeries.setData(
      aligned.candles.map((c) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );
    chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } });

    // Trade Plan horizontal lines directly on the candlestick chart
    if (showPlan && tradeOverlay) {
      const refEntry = tradeOverlay.entryFillPrice ?? (tradeOverlay.entryLow + tradeOverlay.entryHigh) / 2;

      candleSeries.createPriceLine({
        price: tradeOverlay.target2,
        color: '#10b981',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `Target 2 Profit Exit (${pctFrom(refEntry, tradeOverlay.target2)})`,
      });

      candleSeries.createPriceLine({
        price: tradeOverlay.target1,
        color: '#22c55e',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `Target 1 Profit Exit (${pctFrom(refEntry, tradeOverlay.target1)})`,
      });

      candleSeries.createPriceLine({
        price: tradeOverlay.entryHigh,
        color: '#38bdf8',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Entry Zone High',
      });

      candleSeries.createPriceLine({
        price: tradeOverlay.entryLow,
        color: '#0ea5e9',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Entry Zone Low',
      });

      if (tradeOverlay.entryFillPrice != null) {
        candleSeries.createPriceLine({
          price: tradeOverlay.entryFillPrice,
          color: '#818cf8',
          lineWidth: 2,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'Entered',
        });
      }

      candleSeries.createPriceLine({
        price: tradeOverlay.stopLoss,
        color: '#ef4444',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: tradeOverlay.slTrailedToBreakeven
          ? 'Trailing Stop Loss (Breakeven)'
          : `Stop Loss (${pctFrom(refEntry, tradeOverlay.stopLoss)})`,
      });
    }

    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      lastValueVisible: false,
      priceLineVisible: false,
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });
    volSeries.setData(
      aligned.candles.map((c) => ({
        time: c.time as Time,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(34, 197, 94, 0.32)' : 'rgba(239, 68, 68, 0.32)',
      })),
    );

    const addLine = (seriesArr: (number | null)[], color: string, dashed = false) => {
      const pts = aligned.candles
        .map((c, i) => (seriesArr[i] != null ? { time: c.time as Time, value: seriesArr[i] as number } : null))
        .filter((x): x is { time: Time; value: number } => x !== null);
      if (pts.length === 0) return;
      const ls = chart.addSeries(LineSeries, {
        color,
        lineWidth: 1,
        lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      ls.setData(pts);
    };

    if (overlays.sma20) addLine(aligned.sma20, '#38bdf8');
    if (overlays.sma50) addLine(aligned.sma50, '#f59e0b');
    if (overlays.sma200) addLine(aligned.sma200, '#a855f7');
    if (overlays.bb) {
      addLine(aligned.bbUpper, 'rgba(148,163,184,0.75)', true);
      addLine(aligned.bbMiddle, 'rgba(148,163,184,0.45)', true);
      addLine(aligned.bbLower, 'rgba(148,163,184,0.75)', true);
    }

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHovered(null);
        return;
      }
      const c = candleByTime.get(String(param.time)) ?? null;
      setHovered(c);
    });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [aligned, baseChartOpts, candleByTime, overlays, showPlan, tradeOverlay]);

  // RSI (14) sub-panel
  useEffect(() => {
    const el = rsiRef.current;
    if (!showRsi || !el || aligned.candles.length === 0) return;

    const pts = aligned.candles
      .map((c, i) => (aligned.rsi14[i] != null ? { time: c.time as Time, value: aligned.rsi14[i] as number } : null))
      .filter((x): x is { time: Time; value: number } => x !== null);
    if (pts.length === 0) return;

    const chart = createChart(el, { ...baseChartOpts, width: el.clientWidth, height: 115 });
    const rsiSeries = chart.addSeries(LineSeries, {
      color: '#38bdf8',
      lineWidth: 2,
      priceLineVisible: false,
    });
    rsiSeries.setData(pts);
    rsiSeries.createPriceLine({ price: 70, color: 'rgba(239,68,68,0.5)', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '' });
    rsiSeries.createPriceLine({ price: 30, color: 'rgba(34,197,94,0.5)', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '' });
    chart.timeScale().fitContent();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [aligned, baseChartOpts, showRsi]);

  // MACD sub-panel
  useEffect(() => {
    const el = macdRef.current;
    if (!showMacd || !el || aligned.candles.length === 0) return;

    const histPts = aligned.candles
      .map((c, i) =>
        aligned.macdHist[i] != null
          ? {
              time: c.time as Time,
              value: aligned.macdHist[i] as number,
              color: (aligned.macdHist[i] as number) >= 0 ? 'rgba(34,197,94,0.55)' : 'rgba(239,68,68,0.55)',
            }
          : null,
      )
      .filter((x): x is { time: Time; value: number; color: string } => x !== null);

    const macdPts = aligned.candles
      .map((c, i) => (aligned.macd[i] != null ? { time: c.time as Time, value: aligned.macd[i] as number } : null))
      .filter((x): x is { time: Time; value: number } => x !== null);

    const sigPts = aligned.candles
      .map((c, i) => (aligned.macdSignal[i] != null ? { time: c.time as Time, value: aligned.macdSignal[i] as number } : null))
      .filter((x): x is { time: Time; value: number } => x !== null);

    if (macdPts.length === 0 && histPts.length === 0) return;

    const chart = createChart(el, { ...baseChartOpts, width: el.clientWidth, height: 120 });

    if (histPts.length) {
      const h = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false });
      h.setData(histPts);
    }
    if (macdPts.length) {
      const m = chart.addSeries(LineSeries, { color: '#38bdf8', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      m.setData(macdPts);
    }
    if (sigPts.length) {
      const s = chart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      s.setData(sigPts);
    }
    chart.timeScale().fitContent();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [aligned, baseChartOpts, showMacd]);

  const activeCandle = hovered ?? aligned.candles[aligned.candles.length - 1] ?? null;
  const lastClose = aligned.candles[aligned.candles.length - 1]?.close ?? 0;
  const latestRsi = [...aligned.rsi14].reverse().find((v) => v != null) ?? null;
  const latestMacd = [...aligned.macd].reverse().find((v) => v != null) ?? null;
  const latestSignal = [...aligned.macdSignal].reverse().find((v) => v != null) ?? null;

  const toggleOverlay = (k: OverlayKey) => setOverlays((o) => ({ ...o, [k]: !o[k] }));
  const refEntry = tradeOverlay
    ? tradeOverlay.entryFillPrice ?? (tradeOverlay.entryLow + tradeOverlay.entryHigh) / 2
    : 0;
  const badge = tradeOverlay ? statusLabel(tradeOverlay.status) : null;

  if (aligned.candles.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-400 dark:border-slate-700">
        No historical price data available yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Overlay & sub-panel toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {tradeOverlay && (
            <button
              type="button"
              onClick={() => setShowPlan((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer',
                showPlan
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'border-slate-200/70 bg-transparent text-slate-400 hover:text-slate-600 dark:border-slate-800 dark:text-slate-500',
              )}
            >
              <Target className="h-3 w-3" />
              Entry / SL / Targets
            </button>
          )}
          {OVERLAY_META.map(({ key, label, color }) => {
            const on = overlays[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleOverlay(key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer',
                  on
                    ? 'border-slate-300 bg-slate-100 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white'
                    : 'border-slate-200/70 bg-transparent text-slate-400 hover:text-slate-600 dark:border-slate-800 dark:text-slate-500 dark:hover:text-slate-300',
                )}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color, opacity: on ? 1 : 0.35 }} />
                {label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowRsi((v) => !v)}
            className={cn(
              'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer',
              showRsi
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400'
                : 'border-slate-200 text-slate-400 dark:border-slate-800',
            )}
          >
            RSI (14)
          </button>
          <button
            type="button"
            onClick={() => setShowMacd((v) => !v)}
            className={cn(
              'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer',
              showMacd
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400'
                : 'border-slate-200 text-slate-400 dark:border-slate-800',
            )}
          >
            MACD
          </button>
        </div>
      </div>

      {/* Trade Plan Legend & Watchlist Alert Bar */}
      {showPlan && tradeOverlay && (
        <div className="rounded-xl border border-slate-200/80 bg-slate-100/70 p-2.5 dark:border-slate-800/80 dark:bg-slate-900/60 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {badge && (
                <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1', badge.tone)}>
                  {badge.text}
                </span>
              )}
              {tradeOverlay.isCustom && (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500">
                  Altered Plan
                </span>
              )}
              {tradeOverlay.entryFillPrice != null && (
                <span className="text-[11px] font-semibold tabular-nums text-indigo-500 dark:text-indigo-400">
                  Filled @ {rs(tradeOverlay.entryFillPrice)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {onToggleWatchAlert && (
                <button
                  type="button"
                  onClick={onToggleWatchAlert}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer',
                    tradeOverlay.isWatched && tradeOverlay.alertsEnabled
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-300 bg-white text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
                  )}
                >
                  {tradeOverlay.isWatched && tradeOverlay.alertsEnabled ? (
                    <>
                      <Bell className="h-3 w-3" /> Watchlist Alerts ON
                    </>
                  ) : (
                    <>
                      <BellOff className="h-3 w-3" /> {tradeOverlay.isWatched ? 'Alerts Paused' : 'Watch & Alert'}
                    </>
                  )}
                </button>
              )}
              {onMarkEntered && tradeOverlay.status === 'waiting_entry' && lastClose > 0 && (
                <button
                  type="button"
                  onClick={() => onMarkEntered(lastClose)}
                  title="Lock Entry Price now and auto-adjust/arm Stop Loss, Target 1 & Target 2"
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2 py-1 text-[11px] font-bold text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-400 cursor-pointer"
                >
                  <CheckCircle2 className="h-3 w-3" /> Mark Entered
                </button>
              )}
              {onResetPlan && tradeOverlay.status !== 'waiting_entry' && (
                <button
                  type="button"
                  onClick={onResetPlan}
                  title="Reset status back to Waiting for Entry Zone"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200/70 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingPlan((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <Pencil className="h-3 w-3" /> Alter Levels
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
            <div className="rounded-lg bg-sky-500/10 border border-sky-500/25 px-2.5 py-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                Entry Zone
              </div>
              <div className="font-extrabold text-slate-900 dark:text-white">
                {fmt(tradeOverlay.entryLow)} – {fmt(tradeOverlay.entryHigh)}
              </div>
            </div>
            <div className="rounded-lg bg-red-500/10 border border-red-500/25 px-2.5 py-1.5">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-red-500">
                <ShieldAlert className="h-3 w-3" />
                {tradeOverlay.slTrailedToBreakeven ? 'Trailing SL (BE)' : 'Stop Loss'}
              </div>
              <div className="font-extrabold text-red-500">
                {rs(tradeOverlay.stopLoss)}{' '}
                <span className="text-[10px] font-semibold opacity-80">{pctFrom(refEntry, tradeOverlay.stopLoss)}</span>
              </div>
            </div>
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Target 1 · Profit Exit
              </div>
              <div className="font-extrabold text-emerald-600 dark:text-emerald-400">
                {rs(tradeOverlay.target1)}{' '}
                <span className="text-[10px] font-semibold opacity-80">{pctFrom(refEntry, tradeOverlay.target1)}</span>
              </div>
            </div>
            <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-500">
                Target 2 · Full Profit
              </div>
              <div className="font-extrabold text-emerald-500">
                {rs(tradeOverlay.target2)}{' '}
                <span className="text-[10px] font-semibold opacity-80">{pctFrom(refEntry, tradeOverlay.target2)}</span>
              </div>
            </div>
          </div>

          {editingPlan && (
            <TradePlanEditor
              symbol={tradeOverlay.symbol}
              plan={tradeOverlay as Pick<TrackedTradePlan, 'side' | 'entryLow' | 'entryHigh' | 'stopLoss' | 'target1' | 'target2'>}
              aiPlan={aiPlan}
              action={action}
              onClose={() => setEditingPlan(false)}
            />
          )}
        </div>
      )}

      {/* OHLCV Readout Bar */}
      {activeCandle && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
          <span className="font-semibold text-slate-700 dark:text-slate-200">{activeCandle.time}</span>
          <span>O <strong className="text-slate-800 dark:text-slate-200">{fmt(activeCandle.open)}</strong></span>
          <span>H <strong className="text-up">{fmt(activeCandle.high)}</strong></span>
          <span>L <strong className="text-down">{fmt(activeCandle.low)}</strong></span>
          <span>C <strong className="text-slate-800 dark:text-slate-200">{fmt(activeCandle.close)}</strong></span>
          <span>Vol <strong className="text-slate-800 dark:text-slate-200">{compact(activeCandle.volume)}</strong></span>
        </div>
      )}

      {/* Main Candlestick + Volume + Trade Levels Chart */}
      <div ref={mainRef} className="w-full" style={{ height: 350 }} />

      {/* RSI Panel */}
      {showRsi && (
        <div className="border-t border-slate-200/70 pt-2 dark:border-slate-800/70">
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-500 dark:text-slate-400">RSI (14)</span>
            {latestRsi != null && (
              <span
                className={cn(
                  'font-bold tabular-nums',
                  latestRsi >= 70 ? 'text-down' : latestRsi <= 30 ? 'text-up' : 'text-sky-500',
                )}
              >
                {latestRsi.toFixed(1)} {latestRsi >= 70 ? '· Overbought' : latestRsi <= 30 ? '· Oversold' : ''}
              </span>
            )}
          </div>
          <div ref={rsiRef} className="w-full" style={{ height: 115 }} />
        </div>
      )}

      {/* MACD Panel */}
      {showMacd && (
        <div className="border-t border-slate-200/70 pt-2 dark:border-slate-800/70">
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-slate-500 dark:text-slate-400">MACD (12, 26, 9)</span>
              <span className="inline-flex items-center gap-1 text-sky-500">
                <span className="h-1.5 w-3 rounded-full bg-sky-400" /> MACD
              </span>
              <span className="inline-flex items-center gap-1 text-amber-500">
                <span className="h-1.5 w-3 rounded-full bg-amber-400" /> Signal
              </span>
            </div>
            {latestMacd != null && (
              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                {latestMacd.toFixed(2)} / {latestSignal != null ? latestSignal.toFixed(2) : '—'}
              </span>
            )}
          </div>
          <div ref={macdRef} className="w-full" style={{ height: 120 }} />
        </div>
      )}
    </div>
  );
}
