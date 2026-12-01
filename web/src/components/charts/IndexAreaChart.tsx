import { useEffect, useRef, useState } from 'react';
import { AreaSeries, ColorType, createChart, type IChartApi, type Time } from 'lightweight-charts';
import type { Candle } from '../../api/types';
import { fmt } from '../../lib/format';
import { useTheme } from '../../lib/storage';

function dedupeCandles(candles: Candle[]): Candle[] {
  const map = new Map<string, Candle>();
  for (const c of candles) {
    if (c.time && Number.isFinite(c.close)) map.set(c.time, c);
  }
  return [...map.values()].sort((a, b) => a.time.localeCompare(b.time));
}

export function IndexAreaChart({ candles, height = 240 }: { candles: Candle[]; height?: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const { isDark } = useTheme();
  const [hovered, setHovered] = useState<{ time: string; value: number } | null>(null);

  const sorted = dedupeCandles(candles);
  const isPositive = sorted.length >= 2 ? sorted[sorted.length - 1].close >= sorted[0].close : true;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || sorted.length === 0) return;

    const lineColor = isPositive ? '#22c55e' : '#ef4444';
    const topColor = isPositive ? 'rgba(34, 197, 94, 0.34)' : 'rgba(239, 68, 68, 0.34)';
    const bottomColor = isPositive ? 'rgba(34, 197, 94, 0.01)' : 'rgba(239, 68, 68, 0.01)';

    const chart = createChart(el, {
      height,
      width: el.clientWidth,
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
      rightPriceScale: {
        borderVisible: false,
      },
      timeScale: {
        borderVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
      },
      crosshair: {
        vertLine: { color: isDark ? 'rgba(56,189,248,0.4)' : 'rgba(14,165,233,0.4)', width: 1, style: 2 },
        horzLine: { color: isDark ? 'rgba(56,189,248,0.4)' : 'rgba(14,165,233,0.4)', width: 1, style: 2 },
      },
      handleScale: { mouseWheel: false },
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor,
      topColor,
      bottomColor,
      lineWidth: 2,
      priceLineVisible: false,
    });

    series.setData(sorted.map((c) => ({ time: c.time as Time, value: c.close })));
    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData.size) {
        setHovered(null);
        return;
      }
      const pt = param.seriesData.get(series) as { value?: number } | undefined;
      if (pt && typeof pt.value === 'number') {
        setHovered({ time: String(param.time), value: pt.value });
      }
    });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
        }
      }
    });
    ro.observe(el);
    chartRef.current = chart;

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, isDark, height]);

  if (sorted.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400 dark:border-slate-700"
        style={{ height }}
      >
        No index history available
      </div>
    );
  }

  return (
    <div className="relative">
      {hovered && (
        <div className="pointer-events-none absolute left-2 top-1 z-10 flex items-center gap-2 rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs text-white backdrop-blur dark:bg-slate-800/90">
          <span className="text-slate-300">{hovered.time}</span>
          <span className="font-bold tabular-nums">{fmt(hovered.value, 2)}</span>
        </div>
      )}
      <div ref={containerRef} className="w-full" style={{ height }} />
    </div>
  );
}
