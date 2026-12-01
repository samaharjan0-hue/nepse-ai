import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { api } from './client';

const MIN = 60_000;

export const useHealth = () => useQuery({ queryKey: ['health'], queryFn: () => api.health(), refetchInterval: MIN, retry: 1 });
export const useMarket = () => useQuery({ queryKey: ['market'], queryFn: api.marketSummary, refetchInterval: MIN });
export const useIndexHistory = (days = 365) =>
  useQuery({ queryKey: ['indexHistory', days], queryFn: () => api.indexHistory(days), staleTime: 5 * MIN, refetchInterval: 5 * MIN });
export const useStocks = () => useQuery({ queryKey: ['stocks'], queryFn: api.stocks, refetchInterval: MIN });
export const useStock = (symbol: string) =>
  useQuery({ queryKey: ['stock', symbol], queryFn: () => api.stock(symbol), refetchInterval: MIN, enabled: !!symbol });
export const useStockHistory = (symbol: string, days: number) =>
  useQuery({
    queryKey: ['stockHistory', symbol, days],
    queryFn: () => api.stockHistory(symbol, days),
    staleTime: 5 * MIN,
    placeholderData: keepPreviousData,
    enabled: !!symbol,
  });
export const usePrediction = (symbol: string) =>
  useQuery({ queryKey: ['prediction', symbol], queryFn: () => api.prediction(symbol), staleTime: 5 * MIN, enabled: !!symbol });
export const useSignals = (action?: string, limit = 50) =>
  useQuery({ queryKey: ['signals', action ?? 'all', limit], queryFn: () => api.signals(action, limit), refetchInterval: 5 * MIN });
export const useNews = (opts: { symbol?: string; q?: string; limit?: number } = {}) =>
  useQuery({
    queryKey: ['news', opts.symbol ?? '', opts.q ?? '', opts.limit ?? 50],
    queryFn: () => api.news(opts),
    refetchInterval: 5 * MIN,
    placeholderData: keepPreviousData,
  });
export const useSearch = (q: string) =>
  useQuery({ queryKey: ['search', q], queryFn: () => api.search(q), enabled: q.trim().length > 0, staleTime: 5 * MIN });
export const useAgentStatus = () => useQuery({ queryKey: ['agentStatus'], queryFn: api.agentStatus, staleTime: 5 * MIN });
