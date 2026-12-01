import { useMemo, useState } from 'react';
import type { ScenarioPathPoint } from '../../api/types';
import { fmt, pct, rs } from '../../lib/format';

export function ScenarioFanChart({
  paths,
  currentPrice,
}: {
  paths: ScenarioPathPoint[];
  currentPrice: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const sorted = useMemo(() => [...paths].sort((a, b) => a.day - b.day), [paths]);

  if (sorted.length < 2) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400 dark:border-slate-700">
        Scenario projection paths unavailable
      </div>
    );
  }

  const W = 640;
  const H = 250;
  const pad = { top: 20, right: 62, bottom: 32, left: 16 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const minDay = sorted[0].day;
  const maxDay = sorted[sorted.length - 1].day || 60;

  let minP = currentPrice;
  let maxP = currentPrice;
  for (const pt of sorted) {
    if (pt.p10 < minP) minP = pt.p10;
    if (pt.p90 > maxP) maxP = pt.p90;
  }
  const margin = Math.max((maxP - minP) * 0.1, currentPrice * 0.02, 1);
  minP = Math.max(0, minP - margin);
  maxP = maxP + margin;

  const xOf = (day: number) => pad.left + ((day - minDay) / Math.max(1, maxDay - minDay)) * plotW;
  const yOf = (price: number) => pad.top + ((maxP - price) / Math.max(1e-6, maxP - minP)) * plotH;

  const bandPath = (upperKey: keyof ScenarioPathPoint, lowerKey: keyof ScenarioPathPoint) => {
    const top = sorted.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.day).toFixed(1)},${yOf(p[upperKey]).toFixed(1)}`).join(' ');
    const bot = [...sorted]
      .reverse()
      .map((p) => `L${xOf(p.day).toFixed(1)},${yOf(p[lowerKey]).toFixed(1)}`)
      .join(' ');
    return `${top} ${bot} Z`;
  };

  const linePath = (key: keyof ScenarioPathPoint) =>
    sorted.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.day).toFixed(1)},${yOf(p[key]).toFixed(1)}`).join(' ');

  // Y-axis ticks (5 ticks)
  const yTicks = Array.from({ length: 5 }, (_, i) => minP + ((maxP - minP) * i) / 4);
  // X-axis milestone ticks
  const xTicks = [
    { day: 0, label: 'Now' },
    { day: 5, label: '1W' },
    { day: 20, label: '1M' },
    { day: 40, label: '2M' },
    { day: maxDay, label: maxDay >= 55 ? '3M' : `${maxDay}d` },
  ].filter((t) => t.day >= minDay && t.day <= maxDay);

  const active = hoverIdx != null ? sorted[hoverIdx] : sorted[sorted.length - 1];
  const last = sorted[sorted.length - 1];
  const baseUp = last.p50 >= currentPrice;

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(pad.left, Math.min(pad.left + plotW, relX));
    const targetDay = minDay + ((clamped - pad.left) / plotW) * (maxDay - minDay);
    let best = 0;
    let bestDist = Infinity;
    sorted.forEach((p, i) => {
      const d = Math.abs(p.day - targetDay);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    setHoverIdx(best);
  };

  const pctDiff = (v: number) => (currentPrice > 0 ? ((v - currentPrice) / currentPrice) * 100 : 0);

  return (
    <div className="space-y-2.5">
      {/* Interactive Readout Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100/80 px-3 py-2 text-xs dark:bg-slate-800/60">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-800 dark:text-slate-100">
            {active.day === 0 ? 'Today (Day 0)' : `Trading Day +${active.day}`}
          </span>
          <span className="text-[11px] text-slate-400">
            {hoverIdx === null ? '(Hover/drag chart to inspect)' : ''}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums text-[11px]">
          <span className="text-red-500">
            Bear P10: <strong>{fmt(active.p10)}</strong> ({pct(pctDiff(active.p10), 1)})
          </span>
          <span className="text-sky-600 dark:text-sky-400">
            Base P50: <strong>{fmt(active.p50)}</strong> ({pct(pctDiff(active.p50), 1)})
          </span>
          <span className="text-emerald-600 dark:text-emerald-400">
            Bull P90: <strong>{fmt(active.p90)}</strong> ({pct(pctDiff(active.p90), 1)})
          </span>
        </div>
      </div>

      {/* SVG Fan Chart */}
      <div className="relative w-full overflow-hidden rounded-xl border border-slate-200/70 bg-slate-50/70 dark:border-slate-800/80 dark:bg-slate-950/50">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full select-none touch-none"
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="fanOuter" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22c55e" stopOpacity="0.22" />
              <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#ef4444" stopOpacity="0.22" />
            </linearGradient>
            <linearGradient id="fanInner" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.18" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid + Right Price Labels */}
          {yTicks.map((val, i) => {
            const y = yOf(val);
            return (
              <g key={i}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={pad.left + plotW}
                  y2={y}
                  className="stroke-slate-300/60 dark:stroke-slate-700/45"
                  strokeWidth="1"
                />
                <text
                  x={pad.left + plotW + 6}
                  y={y + 3.5}
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] tabular-nums"
                >
                  {fmt(val, 0)}
                </text>
              </g>
            );
          })}

          {/* Vertical milestone guides */}
          {xTicks.map((t) => {
            const x = xOf(t.day);
            return (
              <g key={t.day}>
                <line
                  x1={x}
                  y1={pad.top}
                  x2={x}
                  y2={pad.top + plotH}
                  className="stroke-slate-300/50 dark:stroke-slate-800/70"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={H - 10}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium"
                >
                  {t.label}
                </text>
              </g>
            );
          })}

          {/* Current price horizontal baseline */}
          <line
            x1={pad.left}
            y1={yOf(currentPrice)}
            x2={pad.left + plotW}
            y2={yOf(currentPrice)}
            stroke="#94a3b8"
            strokeDasharray="4 4"
            strokeWidth="1"
          />

          {/* P10 - P90 Outer Band */}
          <path d={bandPath('p90', 'p10')} fill="url(#fanOuter)" />

          {/* P25 - P75 Inner Band */}
          <path d={bandPath('p75', 'p25')} fill="url(#fanInner)" />

          {/* P90 & P10 edge lines */}
          <path d={linePath('p90')} fill="none" stroke="#22c55e" strokeWidth="1.25" strokeOpacity="0.7" />
          <path d={linePath('p10')} fill="none" stroke="#ef4444" strokeWidth="1.25" strokeOpacity="0.7" />

          {/* P50 Base median line */}
          <path
            d={linePath('p50')}
            fill="none"
            stroke={baseUp ? '#38bdf8' : '#f59e0b'}
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Starting price dot */}
          <circle cx={xOf(sorted[0].day)} cy={yOf(currentPrice)} r="4" fill="#38bdf8" stroke="#0b1220" strokeWidth="1.5" />

          {/* Interactive Hover Crosshair */}
          {hoverIdx != null && (
            <g>
              <line
                x1={xOf(active.day)}
                y1={pad.top}
                x2={xOf(active.day)}
                y2={pad.top + plotH}
                stroke="#38bdf8"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle cx={xOf(active.day)} cy={yOf(active.p90)} r="3.5" fill="#22c55e" />
              <circle cx={xOf(active.day)} cy={yOf(active.p50)} r="4.5" fill="#38bdf8" stroke="#ffffff" strokeWidth="1.5" />
              <circle cx={xOf(active.day)} cy={yOf(active.p10)} r="3.5" fill="#ef4444" />
            </g>
          )}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-gradient-to-b from-emerald-500/30 to-red-500/30 border border-slate-400/30" />
          P10–P90 (80% range)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-sky-400/35" />
          P25–P75 (50% range)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-sky-400" />
          Base Median (P50)
        </span>
        <span className="ml-auto tabular-nums">Current: {rs(currentPrice)}</span>
      </div>
    </div>
  );
}
