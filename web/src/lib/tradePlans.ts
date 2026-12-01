import { useCallback, useEffect, useState } from 'react';
import type { Action, TradePlan } from '../api/types';

const PLANS_KEY = 'nepse.tradePlans';
const ALERTS_KEY = 'nepse.tradeAlerts';
const PLANS_EVENT = 'nepse:trade-plans-change';
const ALERTS_EVENT = 'nepse:trade-alerts-change';

export type TradeStatus = 'waiting_entry' | 'entered' | 't1_hit' | 't2_hit' | 'sl_hit';

export interface TrackedTradePlan {
  symbol: string;
  side: 'BUY' | 'SELL';
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  target1: number;
  target2: number;
  entryFillPrice: number | null;
  enteredAt: string | null;
  status: TradeStatus;
  alertsEnabled: boolean;
  isCustom: boolean;
  slTrailedToBreakeven?: boolean;
  notified: {
    entry?: boolean;
    t1?: boolean;
    t2?: boolean;
    sl?: boolean;
  };
  updatedAt: string;
}

export interface TradeAlertEvent {
  id: string;
  symbol: string;
  type: 'entry' | 'target1' | 'target2' | 'stoploss';
  title: string;
  message: string;
  price: number;
  level: number;
  ts: string;
  read: boolean;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function readPlans(): Record<string, TrackedTradePlan> {
  try {
    const raw = localStorage.getItem(PLANS_KEY);
    if (!raw) return {};
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

function writePlans(plans: Record<string, TrackedTradePlan>) {
  try {
    localStorage.setItem(PLANS_KEY, JSON.stringify(plans));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(PLANS_EVENT));
}

function readAlerts(): TradeAlertEvent[] {
  try {
    const raw = localStorage.getItem(ALERTS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeAlerts(alerts: TradeAlertEvent[]) {
  try {
    localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts.slice(0, 60)));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(ALERTS_EVENT));
}

export function playAlertChime(kind: TradeAlertEvent['type']) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = kind === 'stoploss' ? 'sawtooth' : 'sine';
    const freqs = kind === 'stoploss' ? [440, 330] : kind === 'entry' ? [523, 659] : [659, 880];
    osc.frequency.setValueAtTime(freqs[0], ctx.currentTime);
    osc.frequency.setValueAtTime(freqs[1], ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    /* ignore audio restriction */
  }
}

export function fireBrowserNotification(ev: TradeAlertEvent) {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(ev.title, {
        body: ev.message,
        icon: './pwa-192.png',
        tag: `${ev.symbol}-${ev.type}`,
      });
    }
  } catch {
    /* ignore */
  }
}

export function sideFromAction(action?: Action): 'BUY' | 'SELL' {
  return action && action.includes('SELL') ? 'SELL' : 'BUY';
}

/**
 * Re-anchor Stop Loss, Target 1, and Target 2 cleanly around the actual entry fill price
 * preserving the original percentage distances from the plan's entry midpoint.
 */
export function recalculateLevelsForEntry(plan: TrackedTradePlan, fillPrice: number): TrackedTradePlan {
  const refMid = (plan.entryLow + plan.entryHigh) / 2 || fillPrice;
  if (plan.isCustom || refMid <= 0) {
    return {
      ...plan,
      entryFillPrice: round1(fillPrice),
      enteredAt: plan.enteredAt ?? new Date().toISOString(),
      status: plan.status === 'waiting_entry' ? 'entered' : plan.status,
      updatedAt: new Date().toISOString(),
    };
  }
  const slPct = (plan.stopLoss - refMid) / refMid;
  const t1Pct = (plan.target1 - refMid) / refMid;
  const t2Pct = (plan.target2 - refMid) / refMid;
  return {
    ...plan,
    entryFillPrice: round1(fillPrice),
    enteredAt: plan.enteredAt ?? new Date().toISOString(),
    stopLoss: round1(Math.max(1, fillPrice * (1 + slPct))),
    target1: round1(Math.max(1, fillPrice * (1 + t1Pct))),
    target2: round1(Math.max(1, fillPrice * (1 + t2Pct))),
    status: 'entered',
    updatedAt: new Date().toISOString(),
  };
}

/** Sync AI trade plan into local storage if not yet entered & not manually customized */
export function syncAiPlan(symbol: string, aiPlan: TradePlan, action: Action, autoEnableAlerts = true): TrackedTradePlan {
  const sym = symbol.toUpperCase();
  const plans = readPlans();
  const existing = plans[sym];
  const side = sideFromAction(action);

  if (existing && (existing.isCustom || existing.status !== 'waiting_entry')) {
    return existing;
  }

  const next: TrackedTradePlan = {
    symbol: sym,
    side,
    entryLow: round1(aiPlan.entryLow),
    entryHigh: round1(aiPlan.entryHigh),
    stopLoss: round1(aiPlan.stopLoss),
    target1: round1(aiPlan.target1),
    target2: round1(aiPlan.target2),
    entryFillPrice: null,
    enteredAt: null,
    status: 'waiting_entry',
    alertsEnabled: existing ? existing.alertsEnabled : autoEnableAlerts,
    isCustom: false,
    slTrailedToBreakeven: false,
    notified: existing?.notified ?? {},
    updatedAt: new Date().toISOString(),
  };

  plans[sym] = next;
  writePlans(plans);
  return next;
}

export function saveCustomPlan(
  symbol: string,
  patch: Partial<Pick<TrackedTradePlan, 'side' | 'entryLow' | 'entryHigh' | 'stopLoss' | 'target1' | 'target2' | 'alertsEnabled' | 'status' | 'entryFillPrice'>>,
  baseAiPlan?: TradePlan | null,
  action?: Action,
): TrackedTradePlan {
  const sym = symbol.toUpperCase();
  const plans = readPlans();
  const cur = plans[sym] ?? {
    symbol: sym,
    side: sideFromAction(action),
    entryLow: round1(baseAiPlan?.entryLow ?? 0),
    entryHigh: round1(baseAiPlan?.entryHigh ?? 0),
    stopLoss: round1(baseAiPlan?.stopLoss ?? 0),
    target1: round1(baseAiPlan?.target1 ?? 0),
    target2: round1(baseAiPlan?.target2 ?? 0),
    entryFillPrice: null,
    enteredAt: null,
    status: 'waiting_entry' as TradeStatus,
    alertsEnabled: true,
    isCustom: true,
    notified: {},
    updatedAt: new Date().toISOString(),
  };

  const editedNumbers =
    patch.entryLow !== undefined ||
    patch.entryHigh !== undefined ||
    patch.stopLoss !== undefined ||
    patch.target1 !== undefined ||
    patch.target2 !== undefined ||
    patch.side !== undefined;

  const entryLow = Math.min(patch.entryLow ?? cur.entryLow, patch.entryHigh ?? cur.entryHigh);
  const entryHigh = Math.max(patch.entryLow ?? cur.entryLow, patch.entryHigh ?? cur.entryHigh);

  const next: TrackedTradePlan = {
    ...cur,
    ...patch,
    entryLow: round1(entryLow),
    entryHigh: round1(entryHigh),
    stopLoss: round1(patch.stopLoss ?? cur.stopLoss),
    target1: round1(patch.target1 ?? cur.target1),
    target2: round1(patch.target2 ?? cur.target2),
    isCustom: editedNumbers ? true : cur.isCustom,
    // Re-arm alert flags when levels change
    notified: editedNumbers
      ? {
          entry: cur.status !== 'waiting_entry',
          t1: false,
          t2: false,
          sl: false,
        }
      : cur.notified,
    updatedAt: new Date().toISOString(),
  };
  plans[sym] = next;
  writePlans(plans);
  return next;
}

export function markPlanEntered(symbol: string, fillPrice: number) {
  const sym = symbol.toUpperCase();
  const plans = readPlans();
  const cur = plans[sym];
  if (!cur) return;
  const updated = recalculateLevelsForEntry(cur, fillPrice);
  updated.notified = { ...updated.notified, entry: true, t1: false, t2: false, sl: false };
  updated.slTrailedToBreakeven = false;
  plans[sym] = updated;
  writePlans(plans);
}

export function resetPlanToAi(symbol: string, aiPlan: TradePlan, action: Action) {
  const sym = symbol.toUpperCase();
  const plans = readPlans();
  plans[sym] = {
    symbol: sym,
    side: sideFromAction(action),
    entryLow: round1(aiPlan.entryLow),
    entryHigh: round1(aiPlan.entryHigh),
    stopLoss: round1(aiPlan.stopLoss),
    target1: round1(aiPlan.target1),
    target2: round1(aiPlan.target2),
    entryFillPrice: null,
    enteredAt: null,
    status: 'waiting_entry',
    alertsEnabled: true,
    isCustom: false,
    slTrailedToBreakeven: false,
    notified: {},
    updatedAt: new Date().toISOString(),
  };
  writePlans(plans);
}

export function deletePlan(symbol: string) {
  const sym = symbol.toUpperCase();
  const plans = readPlans();
  if (plans[sym]) {
    delete plans[sym];
    writePlans(plans);
  }
}

/**
 * Evaluate live prices for all watchlisted stocks.
 * 1) If waiting_entry and price reaches Entry Zone -> transitions to 'entered',
 *    adjusts/locks SL, Target 1 & Target 2 around entry price, and fires Entry alert.
 * 2) Once entered -> monitors Stop Loss, Target 1 (profit exit + trails SL to breakeven),
 *    and Target 2 (full profit exit) and fires alerts.
 */
export function evaluateWatchlistPrices(
  watchlistSymbols: string[],
  quotes: Map<string, { ltp: number; high?: number | null; low?: number | null }>,
): TradeAlertEvent[] {
  if (watchlistSymbols.length === 0 || quotes.size === 0) return [];
  const plans = readPlans();
  const existingAlerts = readAlerts();
  const newAlerts: TradeAlertEvent[] = [];
  let changed = false;

  const pushAlert = (ev: Omit<TradeAlertEvent, 'id' | 'ts' | 'read'>) => {
    const full: TradeAlertEvent = {
      ...ev,
      id: `${ev.symbol}-${ev.type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ts: new Date().toISOString(),
      read: false,
    };
    newAlerts.push(full);
    fireBrowserNotification(full);
    playAlertChime(full.type);
  };

  for (const rawSym of watchlistSymbols) {
    const sym = rawSym.toUpperCase();
    let plan = plans[sym];
    const q = quotes.get(sym);
    if (!plan || !q || !Number.isFinite(q.ltp) || q.ltp <= 0) continue;

    const ltp = q.ltp;
    const isBuy = plan.side === 'BUY';

    // Step 1: Check Entry Zone reach
    if (plan.status === 'waiting_entry') {
      const inEntryZone = ltp >= plan.entryLow && ltp <= plan.entryHigh;
      if (inEntryZone) {
        plan = recalculateLevelsForEntry(plan, ltp);
        plan.notified = { ...plan.notified, entry: true };
        plans[sym] = plan;
        changed = true;
        if (plan.alertsEnabled) {
          pushAlert({
            symbol: sym,
            type: 'entry',
            title: `${sym} reached Entry Zone!`,
            message: `Price hit Rs. ${ltp.toFixed(1)} (zone Rs. ${plan.entryLow}–${plan.entryHigh}). Armed SL Rs. ${plan.stopLoss}, Target 1 Rs. ${plan.target1}, Target 2 Rs. ${plan.target2}.`,
            price: ltp,
            level: ltp,
          });
        }
      }
      continue;
    }

    // Step 2: Active trade — check Target 2, Target 1, Stop Loss
    if (plan.status === 'entered' || plan.status === 't1_hit') {
      const hitSL = isBuy ? ltp <= plan.stopLoss : ltp >= plan.stopLoss;
      const hitT2 = isBuy ? ltp >= plan.target2 : ltp <= plan.target2;
      const hitT1 = isBuy ? ltp >= plan.target1 : ltp <= plan.target1;

      if (hitT2 && !plan.notified.t2) {
        plan = {
          ...plan,
          status: 't2_hit',
          notified: { ...plan.notified, t1: true, t2: true },
          updatedAt: new Date().toISOString(),
        };
        plans[sym] = plan;
        changed = true;
        if (plan.alertsEnabled) {
          const gainPct = plan.entryFillPrice ? Math.abs(((ltp - plan.entryFillPrice) / plan.entryFillPrice) * 100) : 0;
          pushAlert({
            symbol: sym,
            type: 'target2',
            title: `${sym} hit Target 2 Profit Exit!`,
            message: `Reached Rs. ${ltp.toFixed(1)} (Target 2: Rs. ${plan.target2}, +${gainPct.toFixed(1)}% from entry). Full profit exit zone reached.`,
            price: ltp,
            level: plan.target2,
          });
        }
      } else if (hitT1 && !plan.notified.t1) {
        // Alter Stop Loss -> trail to breakeven (entryFillPrice) to lock in profit!
        const breakeven = plan.entryFillPrice ?? (plan.entryLow + plan.entryHigh) / 2;
        const shouldTrail = isBuy ? breakeven > plan.stopLoss : breakeven < plan.stopLoss;
        const nextSl = shouldTrail ? round1(breakeven) : plan.stopLoss;
        plan = {
          ...plan,
          status: 't1_hit',
          stopLoss: nextSl,
          slTrailedToBreakeven: shouldTrail || plan.slTrailedToBreakeven,
          notified: { ...plan.notified, t1: true },
          updatedAt: new Date().toISOString(),
        };
        plans[sym] = plan;
        changed = true;
        if (plan.alertsEnabled) {
          const gainPct = plan.entryFillPrice ? Math.abs(((ltp - plan.entryFillPrice) / plan.entryFillPrice) * 100) : 0;
          pushAlert({
            symbol: sym,
            type: 'target1',
            title: `${sym} hit Target 1 Profit Exit!`,
            message: `Reached Rs. ${ltp.toFixed(1)} (+${gainPct.toFixed(1)}%). Book partial profit — Stop Loss auto-adjusted to breakeven (Rs. ${nextSl}).`,
            price: ltp,
            level: plan.target1,
          });
        }
      } else if (hitSL && !plan.notified.sl) {
        plan = {
          ...plan,
          status: 'sl_hit',
          notified: { ...plan.notified, sl: true },
          updatedAt: new Date().toISOString(),
        };
        plans[sym] = plan;
        changed = true;
        if (plan.alertsEnabled) {
          pushAlert({
            symbol: sym,
            type: 'stoploss',
            title: `${sym} Stop Loss Triggered!`,
            message: `Price reached Rs. ${ltp.toFixed(1)} (SL: Rs. ${plan.stopLoss}). ${plan.slTrailedToBreakeven ? 'Trailing breakeven stop triggered.' : 'Exit to protect capital.'}`,
            price: ltp,
            level: plan.stopLoss,
          });
        }
      }
    }
  }

  if (changed) writePlans(plans);
  if (newAlerts.length > 0) writeAlerts([...newAlerts, ...existingAlerts]);
  return newAlerts;
}

export function useTradePlans() {
  const [plans, setPlans] = useState<Record<string, TrackedTradePlan>>(() => readPlans());

  useEffect(() => {
    const sync = () => setPlans(readPlans());
    window.addEventListener(PLANS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PLANS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return plans;
}

export function useTradeAlerts() {
  const [alerts, setAlerts] = useState<TradeAlertEvent[]>(() => readAlerts());

  useEffect(() => {
    const sync = () => setAlerts(readAlerts());
    window.addEventListener(ALERTS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(ALERTS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const markAllRead = useCallback(() => {
    const next = readAlerts().map((a) => ({ ...a, read: true }));
    writeAlerts(next);
  }, []);

  const clearAll = useCallback(() => {
    writeAlerts([]);
  }, []);

  const unreadCount = alerts.filter((a) => !a.read).length;
  return { alerts, unreadCount, markAllRead, clearAll };
}

export function statusLabel(status: TradeStatus): { text: string; tone: string } {
  switch (status) {
    case 'waiting_entry':
      return { text: 'Waiting for Entry Zone', tone: 'bg-sky-500/15 text-sky-500 ring-sky-500/30' };
    case 'entered':
      return { text: 'Entry Reached · SL & Targets Armed', tone: 'bg-indigo-500/15 text-indigo-400 ring-indigo-500/30' };
    case 't1_hit':
      return { text: 'Target 1 Hit · SL → Breakeven', tone: 'bg-emerald-500/15 text-emerald-500 ring-emerald-500/30' };
    case 't2_hit':
      return { text: 'Target 2 Profit Exit Hit', tone: 'bg-emerald-500/20 text-emerald-400 ring-emerald-500/40' };
    case 'sl_hit':
      return { text: 'Stop Loss Triggered', tone: 'bg-red-500/15 text-red-500 ring-red-500/30' };
  }
}
