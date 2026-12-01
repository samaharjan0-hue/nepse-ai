import {
  Activity,
  Brain,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { Prediction, Reason } from '../api/types';
import { actionTone, cn, dateStr, fmt, isNum, pct, rs, signed, toneHex } from '../lib/format';
import { ScenarioFanChart } from './charts/ScenarioFanChart';
import { ActionBadge, Card } from './ui';

function ScoreGauge({ score, action }: { score: number; action: Prediction['action'] }) {
  const clamped = Math.max(-100, Math.min(100, score));
  const norm = (clamped + 100) / 200; // 0..1
  const angleDeg = 180 - norm * 180; // 180 (left) to 0 (right)
  const rad = (angleDeg * Math.PI) / 180;
  const cx = 110;
  const cy = 98;
  const r = 78;
  const nx = cx + r * Math.cos(rad);
  const ny = cy - r * Math.sin(rad);
  const color = toneHex[actionTone(action)];

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 220 116" className="w-48 sm:w-52">
        <defs>
          <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="35%" stopColor="#f97316" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="65%" stopColor="#84cc16" />
            <stop offset="100%" stopColor="#22c55e" />
          </linearGradient>
        </defs>
        {/* Background track */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          className="stroke-slate-200 dark:stroke-slate-800"
          strokeWidth="14"
          strokeLinecap="round"
        />
        {/* Colored arc */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="url(#gaugeGrad)"
          strokeWidth="10"
          strokeLinecap="round"
          opacity="0.9"
        />
        {/* Needle marker */}
        <line
          x1={cx}
          y1={cy}
          x2={cx + (r - 12) * Math.cos(rad)}
          y2={cy - (r - 12) * Math.sin(rad)}
          stroke={color}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx={nx} cy={ny} r="6.5" fill={color} stroke="#ffffff" strokeWidth="2.5" />
        <circle cx={cx} cy={cy} r="5" fill={color} />

        {/* Score value */}
        <text
          x={cx}
          y={cy - 18}
          textAnchor="middle"
          className="fill-slate-900 dark:fill-white text-[26px] font-extrabold tabular-nums"
        >
          {clamped > 0 ? `+${Math.round(clamped)}` : Math.round(clamped)}
        </text>
        <text x={cx} y={cy - 3} textAnchor="middle" className="fill-slate-400 text-[9px] font-semibold uppercase tracking-wider">
          AI Score (-100 to +100)
        </text>

        {/* Scale labels */}
        <text x={cx - r} y={cy + 14} textAnchor="middle" className="fill-red-500 text-[9px] font-bold">
          -100
        </text>
        <text x={cx} y={cy + 14} textAnchor="middle" className="fill-slate-400 text-[9px] font-semibold">
          0
        </text>
        <text x={cx + r} y={cy + 14} textAnchor="middle" className="fill-emerald-500 text-[9px] font-bold">
          +100
        </text>
      </svg>
    </div>
  );
}

function ReasonRow({ reason, maxAbs }: { reason: Reason; maxAbs: number }) {
  const isBull = reason.signal === 'bullish';
  const isBear = reason.signal === 'bearish';
  const widthPct = Math.min(100, Math.max(8, (Math.abs(reason.impact) / Math.max(1, maxAbs)) * 100));

  return (
    <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-slate-800/80 dark:bg-slate-900/60">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-900 dark:text-white">{reason.factor}</span>
            <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {reason.category}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{reason.detail}</p>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums',
            isBull
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              : isBear
                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
          )}
        >
          {reason.impact > 0 ? `+${reason.impact.toFixed(1)}` : reason.impact.toFixed(1)}
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className={cn(
            'h-full rounded-full',
            isBull ? 'bg-emerald-500' : isBear ? 'bg-red-500' : 'bg-amber-400',
          )}
          style={{ width: `${widthPct}%` }}
        />
      </div>
    </div>
  );
}

function ScoreBarRow({
  label,
  score,
  weight,
  sub,
}: {
  label: string;
  score: number | null;
  weight: number;
  sub?: string;
}) {
  const valid = isNum(score);
  const clamped = valid ? Math.max(-100, Math.min(100, score)) : 0;
  const pctWidth = Math.abs(clamped) / 2; // 0..50% from center
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-800 dark:text-slate-200">{label}</span>
          <span className="text-[11px] text-slate-400">({Math.round(weight * 100)}% wt)</span>
          {sub && <span className="text-[11px] text-sky-500 font-medium">{sub}</span>}
        </div>
        <span
          className={cn(
            'font-bold tabular-nums',
            !valid ? 'text-slate-400' : clamped > 5 ? 'text-up' : clamped < -5 ? 'text-down' : 'text-hold',
          )}
        >
          {valid ? signed(clamped, 1) : 'N/A'}
        </span>
      </div>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div className="absolute inset-y-0 left-1/2 w-px bg-slate-400/60" />
        {valid && (
          <div
            className={cn('absolute inset-y-0 rounded-full', clamped >= 0 ? 'bg-emerald-500' : 'bg-red-500')}
            style={
              clamped >= 0
                ? { left: '50%', width: `${pctWidth}%` }
                : { right: '50%', width: `${pctWidth}%` }
            }
          />
        )}
      </div>
    </div>
  );
}

export function PredictionPanel({ prediction }: { prediction: Prediction }) {
  const tone = actionTone(prediction.action);
  const bullish = prediction.reasons.filter((r) => r.signal === 'bullish');
  const bearish = prediction.reasons.filter((r) => r.signal === 'bearish');
  const neutral = prediction.reasons.filter((r) => r.signal === 'neutral');
  const maxAbsImpact = Math.max(1, ...prediction.reasons.map((r) => Math.abs(r.impact)));

  const whyHeading =
    tone === 'up'
      ? `Why ${prediction.action}?`
      : tone === 'down'
        ? `Why ${prediction.action}?`
        : 'Why HOLD? (Mixed Signals)';

  const riskBadgeCls =
    prediction.tradePlan.riskLevel === 'Low'
      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
      : prediction.tradePlan.riskLevel === 'High'
        ? 'bg-red-500/15 text-red-600 dark:text-red-400'
        : 'bg-amber-500/15 text-amber-700 dark:text-amber-400';

  const pricePct = (target: number) =>
    prediction.price > 0 ? pct(((target - prediction.price) / prediction.price) * 100, 1) : '';

  return (
    <div className="space-y-4">
      {/* Main Hero AI Signal Card */}
      <Card
        className={cn(
          'relative overflow-hidden border-2',
          tone === 'up'
            ? 'border-emerald-500/35 bg-gradient-to-br from-emerald-500/10 via-transparent to-sky-500/5'
            : tone === 'down'
              ? 'border-red-500/35 bg-gradient-to-br from-red-500/10 via-transparent to-orange-500/5'
              : 'border-amber-500/35 bg-gradient-to-br from-amber-500/10 via-transparent to-sky-500/5',
        )}
      >
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="space-y-3 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-600 dark:text-sky-400">
                <Sparkles className="h-3.5 w-3.5" /> AI Prediction
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Horizon: <strong className="text-slate-700 dark:text-slate-200">{prediction.horizonDays} trading days</strong>
              </span>
              <span className="text-xs text-slate-400">· As of {dateStr(prediction.asOf)}</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <ActionBadge action={prediction.action} size="lg" />
              <div className="flex items-center gap-3 text-xs">
                <div className="rounded-xl bg-white/70 px-3 py-1.5 ring-1 ring-slate-200 dark:bg-slate-900/70 dark:ring-slate-700/80">
                  <span className="text-slate-500 dark:text-slate-400">Confidence </span>
                  <strong className="text-sm text-slate-900 dark:text-white tabular-nums">
                    {Math.round(prediction.confidence)}%
                  </strong>
                </div>
                {prediction.model.backtestAccuracy != null && (
                  <div className="rounded-xl bg-white/70 px-3 py-1.5 ring-1 ring-slate-200 dark:bg-slate-900/70 dark:ring-slate-700/80">
                    <span className="text-slate-500 dark:text-slate-400">Model Acc </span>
                    <strong className="text-sm text-sky-600 dark:text-sky-400 tabular-nums">
                      {prediction.model.backtestAccuracy.toFixed(1)}%
                    </strong>
                  </div>
                )}
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">{prediction.summary}</p>
          </div>

          <div className="shrink-0 flex justify-center">
            <ScoreGauge score={prediction.score} action={prediction.action} />
          </div>
        </div>
      </Card>

      {/* Why BUY / Why SELL Reasoning */}
      <Card>
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-sky-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{whyHeading}</h3>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span className="text-up">{bullish.length} Bullish</span>
            <span className="text-slate-400">·</span>
            <span className="text-down">{bearish.length} Bearish</span>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Bullish column */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="h-4 w-4" />
              Bullish Signals ({bullish.length})
            </div>
            {bullish.length > 0 ? (
              bullish.map((r, i) => <ReasonRow key={i} reason={r} maxAbs={maxAbsImpact} />)
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-400 dark:border-slate-800">
                No notable bullish factors detected right now.
              </p>
            )}
          </div>

          {/* Bearish column */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
              <TrendingDown className="h-4 w-4" />
              Bearish Risks ({bearish.length})
            </div>
            {bearish.length > 0 ? (
              bearish.map((r, i) => <ReasonRow key={i} reason={r} maxAbs={maxAbsImpact} />)
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-400 dark:border-slate-800">
                No major bearish signals detected right now.
              </p>
            )}
          </div>
        </div>

        {neutral.length > 0 && (
          <div className="mt-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Neutral Context ({neutral.length})
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {neutral.map((r, i) => (
                <ReasonRow key={i} reason={r} maxAbs={maxAbsImpact} />
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Trade Plan + Levels & Model Breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Trade Plan & Support/Resistance */}
        <Card>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-sky-500" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Trade Plan & Key Levels</h3>
            </div>
            <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-bold', riskBadgeCls)}>
              {prediction.tradePlan.riskLevel} Risk
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/60">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Entry Zone</div>
              <div className="mt-1 text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                {fmt(prediction.tradePlan.entryLow, 1)} – {fmt(prediction.tradePlan.entryHigh, 1)}
              </div>
            </div>
            <div className="rounded-xl bg-red-500/10 p-3 ring-1 ring-red-500/20">
              <div className="text-[11px] font-medium text-red-600 dark:text-red-400">Stop-Loss</div>
              <div className="mt-1 text-sm font-bold tabular-nums text-red-600 dark:text-red-400">
                {rs(prediction.tradePlan.stopLoss, 1)}
              </div>
              <div className="text-[10px] tabular-nums text-red-500/80">{pricePct(prediction.tradePlan.stopLoss)}</div>
            </div>
            <div className="rounded-xl bg-emerald-500/10 p-3 ring-1 ring-emerald-500/20">
              <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Target 1</div>
              <div className="mt-1 text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {rs(prediction.tradePlan.target1, 1)}
              </div>
              <div className="text-[10px] tabular-nums text-emerald-500/80">{pricePct(prediction.tradePlan.target1)}</div>
            </div>
            <div className="rounded-xl bg-emerald-500/10 p-3 ring-1 ring-emerald-500/20">
              <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Target 2</div>
              <div className="mt-1 text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {rs(prediction.tradePlan.target2, 1)}
              </div>
              <div className="text-[10px] tabular-nums text-emerald-500/80">{pricePct(prediction.tradePlan.target2)}</div>
            </div>
            <div className="rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/60 col-span-2 sm:col-span-2">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Risk : Reward Ratio</div>
              <div className="mt-1 text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                {prediction.tradePlan.riskReward != null
                  ? `1 : ${prediction.tradePlan.riskReward.toFixed(2)}`
                  : '—'}
              </div>
              <div className="text-[10px] text-slate-400">Based on entry midpoint to Target 1 vs Stop-Loss</div>
            </div>
          </div>

          {/* Support / Resistance pills */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 border-t border-slate-200/70 pt-3.5 dark:border-slate-800/70">
            <div>
              <div className="mb-1.5 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                <ChevronDown className="h-3.5 w-3.5" /> Support Levels
              </div>
              <div className="flex flex-wrap gap-1.5">
                {prediction.levels.supports.length > 0 ? (
                  prediction.levels.supports.map((lvl, idx) => (
                    <span
                      key={idx}
                      className="rounded-lg bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-300"
                    >
                      S{idx + 1}: {rs(lvl, 1)}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                )}
              </div>
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                <ChevronUp className="h-3.5 w-3.5" /> Resistance Levels
              </div>
              <div className="flex flex-wrap gap-1.5">
                {prediction.levels.resistances.length > 0 ? (
                  prediction.levels.resistances.map((lvl, idx) => (
                    <span
                      key={idx}
                      className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-red-700 dark:text-red-300"
                    >
                      R{idx + 1}: {rs(lvl, 1)}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                )}
              </div>
            </div>
          </div>
        </Card>

        {/* Model Breakdown */}
        <Card>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Brain className="h-4 w-4 text-sky-500" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">AI Model Breakdown</h3>
            </div>
            {prediction.model.trainedAt && (
              <span className="text-[11px] text-slate-400">Trained {dateStr(prediction.model.trainedAt)}</span>
            )}
          </div>

          <div className="space-y-3.5">
            <ScoreBarRow
              label="Technical Rules"
              score={prediction.model.ruleScore}
              weight={prediction.model.weights.rules}
            />
            <ScoreBarRow
              label="ML Ensemble"
              score={prediction.model.mlScore}
              weight={prediction.model.weights.ml}
              sub={
                prediction.model.mlProbUp != null
                  ? `P(Up) ${Math.round(prediction.model.mlProbUp)}%`
                  : undefined
              }
            />
            <ScoreBarRow
              label="Fundamentals"
              score={prediction.model.fundamentalScore}
              weight={prediction.model.weights.fundamentals}
            />
            <ScoreBarRow
              label="News Sentiment"
              score={prediction.model.newsScore}
              weight={prediction.model.weights.news}
            />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-200/70 pt-3.5 text-center dark:border-slate-800/70">
            <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-slate-800/50">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Backtest Acc</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-sky-600 dark:text-sky-400">
                {prediction.model.backtestAccuracy != null ? `${prediction.model.backtestAccuracy.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-slate-800/50">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">ML Up / Down</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                {prediction.model.mlProbUp != null && prediction.model.mlProbDown != null
                  ? `${Math.round(prediction.model.mlProbUp)}% / ${Math.round(prediction.model.mlProbDown)}%`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 p-2.5 dark:bg-slate-800/50">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Samples</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                {prediction.model.samples != null ? fmt(prediction.model.samples, 0) : '—'}
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Possible Outcomes: Fan Chart + Scenario Table */}
      <Card>
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Possible Future Outcomes (Monte Carlo Price Bands)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Simulated price distribution continuing from {rs(prediction.price)} across 1 Week, 1 Month, and 3 Months
            </p>
          </div>
        </div>

        <ScenarioFanChart paths={prediction.scenarioPaths} currentPrice={prediction.price} />

        {/* Scenarios Table */}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-3">Horizon</th>
                <th className="py-2.5 px-2 text-right text-red-500">Bear (P10)</th>
                <th className="py-2.5 px-2 text-right">P25</th>
                <th className="py-2.5 px-2 text-right text-sky-500">Base (P50)</th>
                <th className="py-2.5 px-2 text-right">P75</th>
                <th className="py-2.5 px-2 text-right text-emerald-500">Bull (P90)</th>
                <th className="py-2.5 px-2 text-right">Exp. Return</th>
                <th className="py-2.5 px-2 text-right">Prob Up</th>
                <th className="py-2.5 px-2 text-right">Prob +5%</th>
                <th className="py-2.5 pl-2 text-right">Prob -5%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 tabular-nums dark:divide-slate-800/70">
              {prediction.scenarios.map((sc) => (
                <tr key={sc.horizon} className="hover:bg-slate-100/60 dark:hover:bg-slate-800/40">
                  <td className="py-3 pr-3 font-bold text-slate-900 dark:text-white">
                    {sc.horizon}
                    <span className="ml-1.5 text-[10px] font-normal text-slate-400">({sc.days}d)</span>
                  </td>
                  <td className="py-3 px-2 text-right font-semibold text-red-500">{fmt(sc.bear)}</td>
                  <td className="py-3 px-2 text-right text-slate-600 dark:text-slate-300">{fmt(sc.p25)}</td>
                  <td className="py-3 px-2 text-right font-bold text-sky-600 dark:text-sky-400">{fmt(sc.base)}</td>
                  <td className="py-3 px-2 text-right text-slate-600 dark:text-slate-300">{fmt(sc.p75)}</td>
                  <td className="py-3 px-2 text-right font-semibold text-emerald-500">{fmt(sc.bull)}</td>
                  <td
                    className={cn(
                      'py-3 px-2 text-right font-bold',
                      sc.expectedReturnPct >= 0 ? 'text-up' : 'text-down',
                    )}
                  >
                    {pct(sc.expectedReturnPct, 1)}
                  </td>
                  <td className="py-3 px-2 text-right font-semibold text-slate-800 dark:text-slate-200">
                    {Math.round(sc.probUp)}%
                  </td>
                  <td className="py-3 px-2 text-right text-emerald-600 dark:text-emerald-400">
                    {Math.round(sc.probUp5)}%
                  </td>
                  <td className="py-3 pl-2 text-right text-red-500">{Math.round(sc.probDown5)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 text-xs text-slate-600 dark:text-slate-400">
        {prediction.disclaimer ? (
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        ) : (
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        )}
        <p className="leading-relaxed">
          {prediction.disclaimer ||
            'AI predictions are generated from historical NEPSE data, technical indicators, fundamentals, and public news for educational and analytical purposes only. Not financial advice.'}
        </p>
      </div>
    </div>
  );
}
