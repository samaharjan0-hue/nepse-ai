# NEPSE AI – REST API contract

Base URL: same origin as the website (e.g. `https://nepse-ai.onrender.com`) – all routes are prefixed with `/api`.
All responses are JSON. Times are ISO‑8601 strings in Nepal time (`+05:45`). Numbers may be `null` when unknown.

```ts
type Action = "STRONG BUY" | "BUY" | "HOLD" | "SELL" | "STRONG SELL";

interface StockQuote {
  symbol: string; name: string; sector: string | null;
  ltp: number; change: number; changePct: number;
  open: number | null; high: number | null; low: number | null;
  prevClose: number | null; volume: number; turnover: number | null;
}

interface SignalSummary { action: Action; score: number /* -100..100 */; confidence: number /* 0..100 */; }

interface Candle { time: string /* YYYY-MM-DD */; open: number; high: number; low: number; close: number; volume: number; }
```

## GET /api/health
```ts
{ status: "ok"; version: string; marketOpen: boolean; stocksTracked: number;
  lastMarketUpdate: string | null; lastNewsUpdate: string | null; lastSignalsUpdate: string | null; }
```

## GET /api/market/summary
```ts
interface MarketSummary {
  asOf: string; marketOpen: boolean;
  index: { name: "NEPSE"; value: number; change: number; changePct: number; high52w: number; low52w: number };
  turnover: number; volume: number; transactions: number; scripsTraded: number;
  marketCap: number; floatCap: number;
  advancers: number; decliners: number; unchanged: number;
  topGainers: StockQuote[]; topLosers: StockQuote[]; topTurnover: StockQuote[];   // 10 each
  sectors: { name: string; turnover: number; volume: number }[];
  sentiment: { label: "Bullish" | "Bearish" | "Neutral"; score: number /* -100..100 */; reasons: string[] };
}
```

## GET /api/index/history?days=365
```ts
{ symbol: "NEPSE"; candles: Candle[] }
```

## GET /api/stocks
All traded stocks with latest quote and (if computed) AI signal.
```ts
interface StockListItem extends StockQuote { high52w: number | null; low52w: number | null; signal: SignalSummary | null; }
StockListItem[]
```

## GET /api/search?q=nab
Max 20 matches on symbol or company name (symbol prefix matches first).
```ts
{ symbol: string; name: string; sector: string | null }[]
```

## GET /api/stocks/{symbol}
```ts
interface StockDetail {
  quote: StockQuote;
  fundamentals: {
    sector: string | null; sharesOutstanding: number | null; marketCap: number | null;
    eps: number | null; epsPeriod: string | null; pe: number | null;
    bookValue: number | null; pbv: number | null;
    dividendPct: number | null; dividendPeriod: string | null;
    oneYearYield: number | null; avg120: number | null; avg180: number | null;
  } | null;
  stats52w: {
    high: number; low: number; highDate: string; lowDate: string;
    changePct: number;        // 52-week return %
    avgVolume: number; volatilityPct: number /* annualised */; positionPct: number /* 0 = at low, 100 = at high */;
  };
}
```

## GET /api/stocks/{symbol}/history?days=365
Indicator arrays are aligned 1:1 with `candles` (null where not yet defined).
```ts
{
  symbol: string; candles: Candle[];
  indicators: {
    sma20: (number|null)[]; sma50: (number|null)[]; sma200: (number|null)[];
    ema12: (number|null)[]; ema26: (number|null)[];
    rsi14: (number|null)[]; macd: (number|null)[]; macdSignal: (number|null)[]; macdHist: (number|null)[];
    bbUpper: (number|null)[]; bbMiddle: (number|null)[]; bbLower: (number|null)[];
  };
}
```

## GET /api/stocks/{symbol}/prediction
```ts
interface Reason {
  factor: string;                                   // e.g. "Golden cross (SMA50 > SMA200)"
  category: "Trend" | "Momentum" | "Volatility" | "Volume" | "52-Week" | "Fundamentals" | "News" | "AI Model";
  signal: "bullish" | "bearish" | "neutral";
  impact: number;                                   // signed contribution to score
  detail: string;                                   // plain-language explanation
}
interface Scenario {
  horizon: "1 Week" | "1 Month" | "3 Months"; days: number;
  bear: number /* P10 price */; p25: number; base: number /* P50 */; p75: number; bull: number /* P90 */;
  probUp: number; probUp5: number; probDown5: number;   // 0..100
  expectedReturnPct: number;
}
interface Prediction {
  symbol: string; asOf: string; price: number;
  action: Action; score: number; confidence: number; horizonDays: number;
  summary: string;                                  // paragraph of reasoning
  reasons: Reason[];                                // sorted by |impact| desc
  model: {
    ruleScore: number; mlScore: number | null; fundamentalScore: number; newsScore: number;
    mlProbUp: number | null; mlProbDown: number | null;
    weights: { rules: number; ml: number; fundamentals: number; news: number };
    backtestAccuracy: number | null; trainedAt: string | null; samples: number | null;
  };
  tradePlan: { entryLow: number; entryHigh: number; stopLoss: number; target1: number; target2: number;
               riskReward: number | null; riskLevel: "Low" | "Medium" | "High" };
  levels: { supports: number[]; resistances: number[] };
  scenarios: Scenario[];
  scenarioPaths: { day: number; p10: number; p25: number; p50: number; p75: number; p90: number }[]; // day 0..60
  disclaimer: string;
}
```

## GET /api/signals?action=BUY&limit=50
`action` optional (filters by exact action; `BUY` also includes `STRONG BUY`, `SELL` includes `STRONG SELL`).
```ts
{
  asOf: string | null;
  model: { backtestAccuracy: number | null; trainedAt: string | null };
  items: (SignalSummary & { symbol: string; name: string; sector: string | null; ltp: number; changePct: number; topReason: string })[];
}
```

## GET /api/news?symbol=NABIL&q=dividend&limit=50
```ts
interface NewsItem {
  id: string; title: string; summary: string; url: string; image: string | null;
  source: "Merolagani" | "ShareSansar"; publishedAt: string;
  symbols: string[]; sentiment: "positive" | "negative" | "neutral";
}
NewsItem[]
```

## POST /api/feedback
Body `{ message: string; contact?: string }` → `{ ok: true }`. Used for "Suggest a change"; read by the self-improvement agent.

## GET /api/agent/status
```ts
{ model: { backtestAccuracy: number | null; trainedAt: string | null; samples: number | null;
           weights: { rules: number; ml: number; fundamentals: number; news: number } };
  changelog: string /* markdown */; feedbackCount: number; }
```
