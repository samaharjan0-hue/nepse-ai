import { useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import type { Action, TradePlan } from '../api/types';
import { resetPlanToAi, saveCustomPlan, type TrackedTradePlan } from '../lib/tradePlans';

interface Props {
  symbol: string;
  plan: Pick<TrackedTradePlan, 'side' | 'entryLow' | 'entryHigh' | 'stopLoss' | 'target1' | 'target2'>;
  aiPlan?: TradePlan | null;
  action?: Action;
  onClose: () => void;
}

export function TradePlanEditor({ symbol, plan, aiPlan, action, onClose }: Props) {
  const [entryLow, setEntryLow] = useState(String(plan.entryLow));
  const [entryHigh, setEntryHigh] = useState(String(plan.entryHigh));
  const [stopLoss, setStopLoss] = useState(String(plan.stopLoss));
  const [target1, setTarget1] = useState(String(plan.target1));
  const [target2, setTarget2] = useState(String(plan.target2));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const el = Number(entryLow);
    const eh = Number(entryHigh);
    const sl = Number(stopLoss);
    const t1 = Number(target1);
    const t2 = Number(target2);
    if (![el, eh, sl, t1, t2].every((n) => Number.isFinite(n) && n > 0)) return;
    saveCustomPlan(
      symbol,
      { entryLow: el, entryHigh: eh, stopLoss: sl, target1: t1, target2: t2 },
      aiPlan,
      action,
    );
    onClose();
  };

  return (
    <form
      onSubmit={save}
      className="rounded-xl border border-sky-500/30 bg-slate-50/95 p-3 text-xs space-y-2.5 dark:bg-slate-900/95"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-slate-900 dark:text-white">
          Alter Trade Levels &amp; Alerts ({symbol})
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {[
          ['Entry Low', entryLow, setEntryLow, 'border-sky-500/40'],
          ['Entry High', entryHigh, setEntryHigh, 'border-sky-500/40'],
          ['Stop Loss', stopLoss, setStopLoss, 'border-red-500/40'],
          ['Target 1 (Profit)', target1, setTarget1, 'border-emerald-500/40'],
          ['Target 2 (Profit)', target2, setTarget2, 'border-emerald-400/50'],
        ].map(([label, val, setter, borderCls]) => (
          <label key={String(label)} className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">{String(label)}</span>
            <input
              type="number"
              step="0.1"
              min="1"
              required
              value={String(val)}
              onChange={(e) => (setter as (v: string) => void)(e.target.value)}
              className={`mt-0.5 w-full rounded-lg border bg-white px-2 py-1.5 text-xs font-bold tabular-nums text-slate-900 outline-none focus:ring-2 focus:ring-sky-500/30 dark:bg-slate-800 dark:text-white ${borderCls}`}
            />
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {aiPlan && action ? (
          <button
            type="button"
            onClick={() => {
              resetPlanToAi(symbol, aiPlan, action);
              onClose();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200/70 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" /> Reset to AI Plan
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1 text-[11px] font-bold text-white hover:bg-sky-400 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" /> Save Levels
          </button>
        </div>
      </div>
    </form>
  );
}
