// Development-only mock backend. Loaded lazily ONLY when `?mock=1` is in the URL.
import type {
  Action,
  Candle,
  MarketSummary,
  NewsItem,
  Prediction,
  StockDetail,
  StockHistory,
  StockListItem,
  Series,
} from './types';

let seed = 42;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const COMPANIES: [string, string, string][] = [
  ['NABIL', 'Nabil Bank Limited', 'Commercial Banks'],
  ['NICA', 'NIC Asia Bank Ltd.', 'Commercial Banks'],
  ['GBIME', 'Global IME Bank Limited', 'Commercial Banks'],
  ['NTC', 'Nepal Telecom', 'Others'],
  ['UPPER', 'Upper Tamakoshi Hydropower Ltd', 'Hydro Power'],
  ['API', 'Api Power Company Ltd.', 'Hydro Power'],
  ['NLIC', 'Nepal Life Insurance Co. Ltd.', 'Life Insurance'],
  ['SHIVM', 'Shivam Cements Ltd', 'Manufacturing And Processing'],
  ['HIDCL', 'Hydroelectricity Investment and Development Company Ltd', 'Investment'],
  ['CHCL', 'Chilime Hydropower Company Limited', 'Hydro Power'],
  ['SBL', 'Siddhartha Bank Limited', 'Commercial Banks'],
  ['NIFRA', 'Nepal Infrastructure Bank Limited', 'Investment'],
  ['CIT', 'Citizen Investment Trust', 'Investment'],
  ['SICL', 'Shikhar Insurance Co. Ltd.', 'Non Life Insurance'],
  ['HRL', 'Himalayan Reinsurance Limited', 'Non Life Insurance'],
];

const ACTIONS: Action[] = ['STRONG BUY', 'BUY', 'HOLD', 'SELL', 'STRONG SELL'];
const actionFor = (s: number): Action => (s >= 50 ? 'STRONG BUY' : s >= 15 ? 'BUY' : s > -15 ? 'HOLD' : s > -50 ? 'SELL' : 'STRONG SELL');
void ACTIONS;

function genCandles(start: number, days: number): Candle[] {
  const out: Candle[] = [];
  let p = start;
  const d = new Date();
  d.setDate(d.getDate() - Math.round(days * 1.45));
  while (out.length < days) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() === 5 || d.getDay() === 6) continue;
    const o = p;
    p = Math.max(5, p * (1 + (rnd() - 0.48) * 0.04));
    const h = Math.max(o, p) * (1 + rnd() * 0.015);
    const l = Math.min(o, p) * (1 - rnd() * 0.015);
    out.push({
      time: d.toISOString().slice(0, 10),
      open: +o.toFixed(2),
      high: +h.toFixed(2),
      low: +l.toFixed(2),
      close: +p.toFixed(2),
      volume: Math.round(5000 + rnd() * 60000),
    });
  }
  return out;
}

const sma = (v: number[], n: number): Series => v.map((_, i) => (i + 1 < n ? null : v.slice(i + 1 - n, i + 1).reduce((a, b) => a + b, 0) / n));
const ema = (v: number[], n: number): number[] => {
  const k = 2 / (n + 1);
  const out: number[] = [];
  v.forEach((x, i) => out.push(i === 0 ? x : x * k + out[i - 1] * (1 - k)));
  return out;
};

const stocks: StockListItem[] = COMPANIES.map(([symbol, name, sector]) => {
  const ltp = +(200 + rnd() * 1500).toFixed(1);
  const changePct = +((rnd() - 0.5) * 8).toFixed(2);
  const score = Math.round((rnd() - 0.5) * 180);
  return {
    symbol,
    name,
    sector,
    ltp,
    change: +((ltp * changePct) / 100).toFixed(2),
    changePct,
    open: ltp * 0.99,
    high: ltp * 1.02,
    low: ltp * 0.97,
    prevClose: +(ltp / (1 + changePct / 100)).toFixed(1),
    volume: Math.round(rnd() * 200000),
    turnover: Math.round(rnd() * 200000 * ltp),
    high52w: +(ltp * (1.1 + rnd() * 0.4)).toFixed(1),
    low52w: +(ltp * (0.6 + rnd() * 0.3)).toFixed(1),
    signal: { action: actionFor(score), score, confidence: Math.round(40 + rnd() * 50) },
  };
});

function history(symbol: string, days: number): StockHistory {
  const s = stocks.find((x) => x.symbol === symbol) ?? stocks[0];
  const candles = genCandles(s.ltp * 0.8, days);
  const closes = candles.map((c) => c.close);
  const e12 = ema(closes, 12);
  const e26 = ema(closes, 26);
  const macd = closes.map((_, i) => e12[i] - e26[i]);
  const sig = ema(macd, 9);
  const mid = sma(closes, 20);
  const sd = closes.map((_, i) => {
    if (i < 19) return null;
    const sl = closes.slice(i - 19, i + 1);
    const m = sl.reduce((a, b) => a + b, 0) / 20;
    return Math.sqrt(sl.reduce((a, b) => a + (b - m) ** 2, 0) / 20);
  });
  const rsi: Series = closes.map((_, i) => (i < 14 ? null : 30 + rnd() * 40));
  return {
    symbol: s.symbol,
    candles,
    indicators: {
      sma20: mid,
      sma50: sma(closes, 50),
      sma200: sma(closes, 200),
      ema12: e12,
      ema26: e26,
      rsi14: rsi,
      macd,
      macdSignal: sig,
      macdHist: macd.map((m, i) => m - sig[i]),
      bbUpper: mid.map((m, i) => (m == null || sd[i] == null ? null : m + 2 * sd[i]!)),
      bbMiddle: mid,
      bbLower: mid.map((m, i) => (m == null || sd[i] == null ? null : m - 2 * sd[i]!)),
    },
  };
}

const news: NewsItem[] = Array.from({ length: 14 }, (_, i) => {
  const s = stocks[i % stocks.length];
  const sentiments: NewsItem['sentiment'][] = ['positive', 'negative', 'neutral'];
  return {
    id: String(i),
    title: `${s.name} ${['announces 15% bonus share', 'reports Q1 profit decline', 'AGM scheduled next week', 'gets approval for right share'][i % 4]}`,
    summary: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. The company announced the details at a press meet in Kathmandu.',
    url: 'https://merolagani.com',
    image: i % 3 === 0 ? null : `https://picsum.photos/seed/n${i}/400/240`,
    source: i % 2 ? 'Merolagani' : 'ShareSansar',
    publishedAt: new Date(Date.now() - i * 3.7 * 3600e3).toISOString(),
    symbols: [s.symbol],
    sentiment: sentiments[i % 3],
  };
});

function prediction(symbol: string): Prediction {
  const s = stocks.find((x) => x.symbol === symbol) ?? stocks[0];
  const p = s.ltp;
  const score = s.signal!.score;
  const paths = Array.from({ length: 61 }, (_, d) => {
    const drift = (score / 100) * 0.002 * d;
    const vol = 0.018 * Math.sqrt(d);
    return {
      day: d,
      p10: p * Math.exp(drift - 1.28 * vol),
      p25: p * Math.exp(drift - 0.67 * vol),
      p50: p * Math.exp(drift),
      p75: p * Math.exp(drift + 0.67 * vol),
      p90: p * Math.exp(drift + 1.28 * vol),
    };
  });
  const sc = (h: Prediction['scenarios'][number]['horizon'], days: number) => {
    const pt = paths[Math.min(days, 60)];
    return { horizon: h, days, bear: pt.p10, p25: pt.p25, base: pt.p50, p75: pt.p75, bull: pt.p90, probUp: 50 + score / 5, probUp5: 30 + score / 8, probDown5: 30 - score / 8, expectedReturnPct: ((pt.p50 - p) / p) * 100 };
  };
  return {
    symbol: s.symbol,
    asOf: new Date().toISOString(),
    price: p,
    action: s.signal!.action,
    score,
    confidence: s.signal!.confidence,
    horizonDays: 20,
    summary: `${s.symbol} is trading at Rs. ${p}. Trend indicators are mixed while momentum is ${score > 0 ? 'improving' : 'weakening'}. The ML model estimates a ${50 + score / 5}% probability of a higher close in 20 trading days.`,
    reasons: [
      { factor: 'Golden cross (SMA50 > SMA200)', category: 'Trend', signal: 'bullish', impact: 18, detail: 'The 50-day average crossed above the 200-day average, a classic long-term uptrend signal.' },
      { factor: 'RSI overbought (74)', category: 'Momentum', signal: 'bearish', impact: -12, detail: 'RSI above 70 suggests the stock may be overextended in the short term.' },
      { factor: 'Volume surge', category: 'Volume', signal: 'bullish', impact: 9, detail: 'Volume is 2.1x the 20-day average, confirming buying interest.' },
      { factor: 'Near 52-week high', category: '52-Week', signal: 'neutral', impact: 2, detail: 'Price is within 5% of its 52-week high.' },
      { factor: 'High P/E (32)', category: 'Fundamentals', signal: 'bearish', impact: -8, detail: 'Valuation is above the sector average.' },
      { factor: 'Positive news flow', category: 'News', signal: 'bullish', impact: 6, detail: 'Recent bonus share announcement.' },
      { factor: 'ML model: 62% prob. up', category: 'AI Model', signal: 'bullish', impact: 14, detail: 'Gradient boosting model trained on 5 years of NEPSE data.' },
    ],
    model: { ruleScore: 22, mlScore: 24, fundamentalScore: -10, newsScore: 15, mlProbUp: 62, mlProbDown: 38, weights: { rules: 0.4, ml: 0.35, fundamentals: 0.15, news: 0.1 }, backtestAccuracy: 58.4, trainedAt: new Date().toISOString(), samples: 48210 },
    tradePlan: { entryLow: p * 0.98, entryHigh: p * 1.01, stopLoss: p * 0.92, target1: p * 1.08, target2: p * 1.15, riskReward: 1.9, riskLevel: 'Medium' },
    levels: { supports: [p * 0.95, p * 0.9], resistances: [p * 1.05, p * 1.12] },
    scenarios: [sc('1 Week', 5), sc('1 Month', 20), sc('3 Months', 60)],
    scenarioPaths: paths,
    disclaimer: 'This is not financial advice. Predictions are probabilistic estimates based on historical data and may be wrong.',
  };
}

export async function mockRequest(path: string, init?: RequestInit): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 250));
  const url = new URL(path, 'http://x');
  const p = url.pathname;
  const q = url.searchParams;
  if (p === '/api/health')
    return { status: 'ok', version: 'mock', marketOpen: true, stocksTracked: stocks.length, lastMarketUpdate: new Date().toISOString(), lastNewsUpdate: new Date().toISOString(), lastSignalsUpdate: new Date().toISOString() };
  if (p === '/api/market/summary') {
    const sorted = [...stocks].sort((a, b) => b.changePct - a.changePct);
    const m: MarketSummary = {
      asOf: new Date().toISOString(),
      marketOpen: true,
      index: { name: 'NEPSE', value: 2734.56, change: 23.4, changePct: 0.86, high52w: 2900.1, low52w: 2050.3 },
      turnover: 8_456_000_000,
      volume: 18_500_000,
      transactions: 85432,
      scripsTraded: 312,
      marketCap: 4_400_000_000_000,
      floatCap: 1_500_000_000_000,
      advancers: 180,
      decliners: 110,
      unchanged: 22,
      topGainers: sorted.slice(0, 10),
      topLosers: sorted.slice(-10).reverse(),
      topTurnover: [...stocks].sort((a, b) => (b.turnover ?? 0) - (a.turnover ?? 0)).slice(0, 10),
      sectors: ['Commercial Banks', 'Hydro Power', 'Life Insurance', 'Investment', 'Others', 'Manufacturing And Processing'].map((name) => ({ name, turnover: Math.round(rnd() * 2e9), volume: Math.round(rnd() * 3e6) })),
      sentiment: { label: 'Bullish', score: 34, reasons: ['Advancers outnumber decliners 180 to 110', 'Index above its 50-day moving average', 'Turnover 20% above 1-month average'] },
    };
    return m;
  }
  if (p === '/api/index/history') return { symbol: 'NEPSE', candles: genCandles(2200, Number(q.get('days') ?? 365)) };
  if (p === '/api/stocks') return stocks;
  if (p === '/api/search') {
    const s = (q.get('q') ?? '').toLowerCase();
    return stocks.filter((x) => x.symbol.toLowerCase().includes(s) || x.name.toLowerCase().includes(s)).slice(0, 20).map(({ symbol, name, sector }) => ({ symbol, name, sector }));
  }
  if (p === '/api/signals') {
    const a = q.get('action');
    const items = stocks
      .filter((s) => !a || s.signal!.action.includes(a))
      .sort((x, y) => y.signal!.score - x.signal!.score)
      .map((s) => ({ ...s.signal!, symbol: s.symbol, name: s.name, sector: s.sector, ltp: s.ltp, changePct: s.changePct, topReason: 'Golden cross (SMA50 > SMA200)' }));
    return { asOf: new Date().toISOString(), model: { backtestAccuracy: 58.4, trainedAt: new Date().toISOString() }, items };
  }
  if (p === '/api/news') {
    const sym = q.get('symbol');
    const s = (q.get('q') ?? '').toLowerCase();
    return news.filter((n) => (!sym || n.symbols.includes(sym)) && (!s || n.title.toLowerCase().includes(s)));
  }
  if (p === '/api/feedback' && init?.method === 'POST') return { ok: true };
  if (p === '/api/agent/status')
    return { model: { backtestAccuracy: 58.4, trainedAt: new Date().toISOString(), samples: 48210, weights: { rules: 0.4, ml: 0.35, fundamentals: 0.15, news: 0.1 } }, changelog: '# Changelog\n\n## 2026-12-01\n- Increased **ML weight** to 0.35 after backtest\n- Added news sentiment factor\n\n## 2026-11-28\n- Initial model', feedbackCount: 3 };
  const m = p.match(/^\/api\/stocks\/([^/]+)(\/history|\/prediction)?$/);
  if (m) {
    const sym = decodeURIComponent(m[1]);
    if (m[2] === '/history') return history(sym, Number(q.get('days') ?? 365));
    if (m[2] === '/prediction') return prediction(sym);
    const s = stocks.find((x) => x.symbol === sym) ?? stocks[0];
    const d: StockDetail = {
      quote: s,
      fundamentals: { sector: s.sector, sharesOutstanding: 270_000_000, marketCap: 270_000_000 * s.ltp, eps: 32.5, epsPeriod: 'Q1 82/83', pe: +(s.ltp / 32.5).toFixed(2), bookValue: 210.4, pbv: +(s.ltp / 210.4).toFixed(2), dividendPct: 12.5, dividendPeriod: 'FY 81/82', oneYearYield: 14.2, avg120: s.ltp * 0.97, avg180: s.ltp * 0.95 },
      stats52w: { high: s.high52w!, low: s.low52w!, highDate: '2026-08-12', lowDate: '2026-02-03', changePct: 18.4, avgVolume: 54000, volatilityPct: 28.5, positionPct: ((s.ltp - s.low52w!) / (s.high52w! - s.low52w!)) * 100 },
    };
    return d;
  }
  throw new Error('mock: unknown route ' + p);
}
