import type { Action } from '../api/types';

const nf2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function fmt(v: number | null | undefined, digits = 2): string {
  if (!isNum(v)) return '—';
  if (digits === 2) return nf2.format(v);
  if (digits === 0) return nf0.format(v);
  return new Intl.NumberFormat('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
}

export const rs = (v: number | null | undefined, digits = 2) => (isNum(v) ? `Rs. ${fmt(v, digits)}` : '—');

export function pct(v: number | null | undefined, digits = 2, sign = true): string {
  if (!isNum(v)) return '—';
  return `${sign && v > 0 ? '+' : ''}${v.toFixed(digits)}%`;
}

export function signed(v: number | null | undefined, digits = 2): string {
  if (!isNum(v)) return '—';
  return `${v > 0 ? '+' : ''}${fmt(v, digits)}`;
}

/** Nepali style compact: Arba (1e9), Crore (1e7), Lakh (1e5). */
export function compactNp(v: number | null | undefined, prefix = ''): string {
  if (!isNum(v)) return '—';
  const a = Math.abs(v);
  const s = v < 0 ? '-' : '';
  if (a >= 1e11) return `${s}${prefix}${(a / 1e11).toFixed(2)} Kharba`;
  if (a >= 1e9) return `${s}${prefix}${(a / 1e9).toFixed(2)} Arba`;
  if (a >= 1e7) return `${s}${prefix}${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}${prefix}${(a / 1e5).toFixed(2)} Lakh`;
  return `${s}${prefix}${nf0.format(a)}`;
}

export function compact(v: number | null | undefined): string {
  if (!isNum(v)) return '—';
  return new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '—';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 0) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function dateStr(iso: string | null | undefined, withTime = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return withTime
    ? d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const changeColor = (v: number | null | undefined) =>
  !isNum(v) || v === 0 ? 'text-slate-500 dark:text-slate-400' : v > 0 ? 'text-up' : 'text-down';

export type Tone = 'up' | 'down' | 'hold';
export const actionTone = (a: Action): Tone => (a.includes('BUY') ? 'up' : a.includes('SELL') ? 'down' : 'hold');

export const toneText: Record<Tone, string> = { up: 'text-up', down: 'text-down', hold: 'text-hold' };
export const toneHex: Record<Tone, string> = { up: '#22c55e', down: '#ef4444', hold: '#f59e0b' };

export const scoreTone = (s: number): Tone => (s >= 15 ? 'up' : s <= -15 ? 'down' : 'hold');

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}
