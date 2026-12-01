// Types mirror docs/API.md exactly.

export type Action = 'STRONG BUY' | 'BUY' | 'HOLD' | 'SELL' | 'STRONG SELL';

export interface StockQuote {
  symbol: string;
  name: string;
  sector: string | null;
  ltp: number;
  change: number;
  changePct: number;
  open: number | null;
  high: number | null;
  low: number | null;
  prevClose: number | null;
  volume: number;
  turnover: number | null;
}

export interface SignalSummary {
  action: Action;
  score: number; // -100..100
  confidence: number; // 0..100
}

export interface Candle {
  time: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Health {
  status: 'ok';
  version: string;
  marketOpen: boolean;
  stocksTracked: number;
  lastMarketUpdate: string | null;
  lastNewsUpdate: string | null;
  lastSignalsUpdate: string | null;
}

export interface MarketSummary {
  asOf: string;
  marketOpen: boolean;
  index: { name: 'NEPSE'; value: number; change: number; changePct: number; high52w: number; low52w: number };
  turnover: number;
  volume: number;
  transactions: number;
  scripsTraded: number;
  marketCap: number;
  floatCap: number;
  advancers: number;
  decliners: number;
  unchanged: number;
  topGainers: StockQuote[];
  topLosers: StockQuote[];
  topTurnover: StockQuote[];
  sectors: { name: string; turnover: number; volume: number }[];
  sentiment: { label: 'Bullish' | 'Bearish' | 'Neutral'; score: number; reasons: string[] };
}

export interface IndexHistory {
  symbol: 'NEPSE';
  candles: Candle[];
}

export interface StockListItem extends StockQuote {
  high52w: number | null;
  low52w: number | null;
  signal: SignalSummary | null;
}

export interface SearchResult {
  symbol: string;
  name: string;
  sector: string | null;
}

export interface Fundamentals {
  sector: string | null;
  sharesOutstanding: number | null;
  marketCap: number | null;
  eps: number | null;
  epsPeriod: string | null;
  pe: number | null;
  bookValue: number | null;
  pbv: number | null;
  dividendPct: number | null;
  dividendPeriod: string | null;
  oneYearYield: number | null;
  avg120: number | null;
  avg180: number | null;
}

export interface Stats52w {
  high: number;
  low: number;
  highDate: string;
  lowDate: string;
  changePct: number;
  avgVolume: number;
  volatilityPct: number;
  positionPct: number;
}

export interface StockDetail {
  quote: StockQuote;
  fundamentals: Fundamentals | null;
  stats52w: Stats52w;
}

export type Series = (number | null)[];

export interface StockHistory {
  symbol: string;
  candles: Candle[];
  indicators: {
    sma20: Series;
    sma50: Series;
    sma200: Series;
    ema12: Series;
    ema26: Series;
    rsi14: Series;
    macd: Series;
    macdSignal: Series;
    macdHist: Series;
    bbUpper: Series;
    bbMiddle: Series;
    bbLower: Series;
  };
}

export type ReasonCategory =
  | 'Trend'
  | 'Momentum'
  | 'Volatility'
  | 'Volume'
  | '52-Week'
  | 'Fundamentals'
  | 'News'
  | 'AI Model';

export interface Reason {
  factor: string;
  category: ReasonCategory;
  signal: 'bullish' | 'bearish' | 'neutral';
  impact: number;
  detail: string;
}

export interface Scenario {
  horizon: '1 Week' | '1 Month' | '3 Months';
  days: number;
  bear: number;
  p25: number;
  base: number;
  p75: number;
  bull: number;
  probUp: number;
  probUp5: number;
  probDown5: number;
  expectedReturnPct: number;
}

export interface ModelWeights {
  rules: number;
  ml: number;
  fundamentals: number;
  news: number;
}

export interface ScenarioPathPoint {
  day: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
}

export interface TradePlan {
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  target1: number;
  target2: number;
  riskReward: number | null;
  riskLevel: 'Low' | 'Medium' | 'High';
}

export interface Prediction {
  symbol: string;
  asOf: string;
  price: number;
  action: Action;
  score: number;
  confidence: number;
  horizonDays: number;
  summary: string;
  reasons: Reason[];
  model: {
    ruleScore: number;
    mlScore: number | null;
    fundamentalScore: number;
    newsScore: number;
    mlProbUp: number | null;
    mlProbDown: number | null;
    weights: ModelWeights;
    backtestAccuracy: number | null;
    trainedAt: string | null;
    samples: number | null;
  };
  tradePlan: TradePlan;
  levels: { supports: number[]; resistances: number[] };
  scenarios: Scenario[];
  scenarioPaths: ScenarioPathPoint[];
  disclaimer: string;
}

export type SignalItem = SignalSummary & {
  symbol: string;
  name: string;
  sector: string | null;
  ltp: number;
  changePct: number;
  topReason: string;
};

export interface SignalsResponse {
  asOf: string | null;
  model: { backtestAccuracy: number | null; trainedAt: string | null };
  items: SignalItem[];
}

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  url: string;
  image: string | null;
  source: 'Merolagani' | 'ShareSansar';
  publishedAt: string;
  symbols: string[];
  sentiment: 'positive' | 'negative' | 'neutral';
}

export interface FeedbackBody {
  message: string;
  contact?: string;
}

export interface AgentStatus {
  model: {
    backtestAccuracy: number | null;
    trainedAt: string | null;
    samples: number | null;
    weights: ModelWeights;
  };
  changelog: string;
  feedbackCount: number;
}
