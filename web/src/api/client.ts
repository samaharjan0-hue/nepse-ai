import type {
  AgentStatus,
  FeedbackBody,
  Health,
  IndexHistory,
  MarketSummary,
  NewsItem,
  Prediction,
  SearchResult,
  SignalsResponse,
  StockDetail,
  StockHistory,
  StockListItem,
} from './types';

const API_BASE_KEY = 'nepse.apiBase';

export function getApiBase(): string {
  let base = '';
  try {
    base = localStorage.getItem(API_BASE_KEY) || '';
  } catch {
    /* ignore */
  }
  if (!base) base = (import.meta.env.VITE_API_BASE as string | undefined) || '';
  return base.trim().replace(/\/+$/, '');
}

export function setApiBase(value: string) {
  const v = value.trim().replace(/\/+$/, '');
  if (v) localStorage.setItem(API_BASE_KEY, v);
  else localStorage.removeItem(API_BASE_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function useMock(): boolean {
  if (typeof window === 'undefined') return false;
  return /[?&]mock=1/.test(window.location.search) || /[?&]mock=1/.test(window.location.hash);
}

async function request<T>(path: string, init?: RequestInit & { base?: string; timeoutMs?: number }): Promise<T> {
  if (useMock()) {
    const { mockRequest } = await import('./mock');
    return mockRequest(path, init) as Promise<T>;
  }
  const base = init?.base ?? getApiBase();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 30000);
  let res: Response;
  try {
    res = await fetch(base + path, {
      ...init,
      signal: init?.signal ?? ctrl.signal,
      headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
    });
  } catch (e) {
    throw new ApiError(
      (e as Error)?.name === 'AbortError' ? 'Request timed out' : 'Cannot reach the NEPSE AI server',
      0,
    );
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.detail) msg = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* ignore */
    }
    throw new ApiError(msg, res.status);
  }
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('json')) throw new ApiError('Server did not return JSON – check the server URL', res.status);
  return (await res.json()) as T;
}

const qs = (params: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  health: (base?: string) => request<Health>('/api/health', { base, timeoutMs: 10000 }),
  marketSummary: () => request<MarketSummary>('/api/market/summary'),
  indexHistory: (days = 365) => request<IndexHistory>(`/api/index/history${qs({ days })}`),
  stocks: () => request<StockListItem[]>('/api/stocks'),
  search: (q: string) => request<SearchResult[]>(`/api/search${qs({ q })}`),
  stock: (symbol: string) => request<StockDetail>(`/api/stocks/${encodeURIComponent(symbol)}`),
  stockHistory: (symbol: string, days = 365) =>
    request<StockHistory>(`/api/stocks/${encodeURIComponent(symbol)}/history${qs({ days })}`),
  prediction: (symbol: string) => request<Prediction>(`/api/stocks/${encodeURIComponent(symbol)}/prediction`),
  signals: (action?: string, limit = 50) => request<SignalsResponse>(`/api/signals${qs({ action, limit })}`),
  news: (opts: { symbol?: string; q?: string; limit?: number } = {}) =>
    request<NewsItem[]>(`/api/news${qs({ symbol: opts.symbol, q: opts.q, limit: opts.limit ?? 50 })}`),
  feedback: (body: FeedbackBody) =>
    request<{ ok: true }>('/api/feedback', { method: 'POST', body: JSON.stringify(body) }),
  agentStatus: () => request<AgentStatus>('/api/agent/status'),
};
