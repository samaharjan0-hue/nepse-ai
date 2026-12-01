"""Central state store combining live market snapshots, cached 52W history, news, and AI signals."""
from __future__ import annotations

import asyncio
import json
import logging
import math
from typing import Any

import numpy as np
import pandas as pd

from . import cache, config, indicators, ml_model, news as news_mod, predictor, sources
from .timeutil import is_market_open, iso, now_npt

log = logging.getLogger("store")

FEEDBACK_FILE = config.DATA_DIR / "feedback.jsonl"


def _f(v: Any, default: float = 0.0) -> float:
    try:
        return float(v) if v is not None else default
    except Exception:
        return default


def _slice_days(candles: list[dict], days: int) -> list[dict]:
    if not candles or days <= 0:
        return candles
    # Approximate calendar days -> filter by date string
    cutoff = (now_npt() - pd.Timedelta(days=days)).strftime("%Y-%m-%d")
    sliced = [c for c in candles if c["time"] >= cutoff]
    return sliced if len(sliced) >= 10 else candles[-min(len(candles), max(days, 30)):]


class MarketStore:
    def __init__(self) -> None:
        self.companies: dict[str, dict[str, Any]] = {}          # symbol -> {symbol, name, sector}
        self.quotes: dict[str, dict[str, Any]] = {}             # symbol -> StockQuote + high52w/low52w
        self.market_summary: dict[str, Any] | None = None
        self.nepse_candles: list[dict] = []
        self.news_items: list[dict[str, Any]] = []
        self.signals: dict[str, dict[str, Any]] = {}            # symbol -> signal item
        self.last_market_update: str | None = None
        self.last_news_update: str | None = None
        self.last_signals_update: str | None = None
        self._lock = asyncio.Lock()
        self._batch_running = False
        self._load_warm_cache()

    # ------------------------------------------------------------------ boot warm cache
    def _load_warm_cache(self) -> None:
        c = cache.get("companies")
        if isinstance(c, dict):
            self.companies = c
        q = cache.get("quotes")
        if isinstance(q, dict):
            self.quotes = q
        ms = cache.get("market_summary")
        if isinstance(ms, dict):
            self.market_summary = ms
            self.last_market_update = ms.get("asOf")
        nc = cache.get("history_NEPSE")
        if isinstance(nc, list):
            self.nepse_candles = nc
        nw = cache.get("news_all")
        if isinstance(nw, list):
            self.news_items = nw
            self.last_news_update = cache.get("news_updated_at")
        sg = cache.get("signals_batch")
        if isinstance(sg, dict):
            self.signals = sg.get("items", {})
            self.last_signals_update = sg.get("asOf")
        ml_model.load_model()

    # ------------------------------------------------------------------ refreshers
    async def refresh_companies(self) -> None:
        try:
            rows = await sources.ml_companies()
            for r in rows:
                sym = r["symbol"]
                prev = self.companies.get(sym, {})
                self.companies[sym] = {
                    "symbol": sym,
                    "name": r.get("name") or prev.get("name") or sym,
                    "sector": prev.get("sector"),
                }
            cache.put("companies", self.companies)
            log.info("Loaded %d listed companies", len(self.companies))
        except Exception as e:
            log.warning("refresh_companies failed: %s", e)

    async def refresh_market(self) -> None:
        """Refresh NEPSE index, live quotes, market summary, gainers/losers/turnover & sectors."""
        async with self._lock:
            try:
                if not self.companies:
                    await self.refresh_companies()

                # Fetch primary + secondary in parallel
                ml_sum_t = asyncio.create_task(sources.ml_market_summary())
                ml_live_t = asyncio.create_task(sources.ml_live_market())
                ss_eod_t = asyncio.create_task(sources.ss_today_prices())
                nepse_h_t = asyncio.create_task(sources.ml_history("NEPSE", 420))

                ml_sum, ml_live, ss_eod, nepse_h = await asyncio.gather(
                    ml_sum_t, ml_live_t, ss_eod_t, nepse_h_t, return_exceptions=True
                )

                if isinstance(nepse_h, list) and nepse_h:
                    self.nepse_candles = nepse_h
                    cache.put("history_NEPSE", nepse_h)

                ss_map: dict[str, dict] = ss_eod if isinstance(ss_eod, dict) else {}
                live_map: dict[str, dict] = {}
                if isinstance(ml_live, list):
                    for r in ml_live:
                        live_map[r["symbol"]] = r

                # Build unified quotes dict
                raw_stocks: dict[str, dict] = {}
                if isinstance(ml_sum, dict):
                    for r in (ml_sum.get("stock") or {}).get("detail") or []:
                        raw_stocks[r["s"].upper()] = r

                all_syms = set(raw_stocks) | set(live_map) | set(ss_map)
                quotes: dict[str, dict[str, Any]] = {}

                for sym in all_syms:
                    rs = raw_stocks.get(sym, {})
                    lv = live_map.get(sym, {})
                    ss = ss_map.get(sym, {})
                    comp = self.companies.get(sym, {})

                    ltp = lv.get("ltp") or rs.get("lp") or ss.get("ltp") or ss.get("close")
                    if not ltp or ltp <= 0:
                        continue
                    ltp = float(ltp)
                    chg = rs.get("c")
                    chg_pct = lv.get("changePct") if lv.get("changePct") is not None else ss.get("changePct")
                    prev_close = ss.get("prevClose")
                    if chg is None and ss.get("change") is not None:
                        chg = ss["change"]
                    if chg is None and prev_close:
                        chg = ltp - prev_close
                    if chg is None and chg_pct is not None and (100 + chg_pct) != 0:
                        prev_close = ltp / (1 + chg_pct / 100.0)
                        chg = ltp - prev_close
                    chg = float(chg or 0.0)
                    if prev_close is None:
                        prev_close = round(ltp - chg, 2) if (ltp - chg) > 0 else ltp
                    if chg_pct is None:
                        chg_pct = (chg / prev_close * 100.0) if prev_close else 0.0

                    vol = _f(lv.get("volume") or rs.get("q") or ss.get("volume"), 0.0)
                    turnover = ss.get("turnover")
                    if turnover is None and vol > 0:
                        turnover = round(vol * ltp, 2)

                    name = lv.get("name") or ss.get("name") or comp.get("name") or sym
                    if sym not in self.companies:
                        self.companies[sym] = {"symbol": sym, "name": name, "sector": None}
                    elif self.companies[sym].get("name") == sym and name != sym:
                        self.companies[sym]["name"] = name

                    day_open = lv.get("open") or ss.get("open")
                    day_high = lv.get("high") or ss.get("high")
                    day_low = lv.get("low") or ss.get("low")
                    if day_high is not None and day_low is not None and day_high < day_low:
                        day_high, day_low = day_low, day_high

                    prev_q = self.quotes.get(sym, {})
                    quotes[sym] = {
                        "symbol": sym,
                        "name": name,
                        "sector": self.companies.get(sym, {}).get("sector") or prev_q.get("sector"),
                        "ltp": round(ltp, 2),
                        "change": round(chg, 2),
                        "changePct": round(float(chg_pct), 2),
                        "open": day_open,
                        "high": day_high,
                        "low": day_low,
                        "prevClose": round(float(prev_close), 2) if prev_close else None,
                        "volume": int(vol),
                        "turnover": round(float(turnover), 2) if turnover is not None else None,
                        "high52w": ss.get("high52w") or prev_q.get("high52w"),
                        "low52w": ss.get("low52w") or prev_q.get("low52w"),
                    }

                if quotes:
                    self.quotes = quotes
                    cache.put("quotes", quotes)

                # Index stats from nepse_candles
                idx_val, idx_chg, idx_pct, idx_h52, idx_l52 = 0.0, 0.0, 0.0, 0.0, 0.0
                if self.nepse_candles:
                    last_c = self.nepse_candles[-1]
                    prev_c = self.nepse_candles[-2] if len(self.nepse_candles) >= 2 else last_c
                    idx_val = float(last_c["close"])
                    idx_chg = round(idx_val - float(prev_c["close"]), 2)
                    idx_pct = round((idx_chg / float(prev_c["close"]) * 100.0) if prev_c["close"] else 0.0, 2)
                    w52 = self.nepse_candles[-252:]
                    idx_h52 = round(max(c["high"] for c in w52), 2)
                    idx_l52 = round(min(c["low"] for c in w52), 2)

                overall = (ml_sum.get("overall") if isinstance(ml_sum, dict) else {}) or {}
                sectors_raw = ((ml_sum.get("sector") or {}).get("detail") if isinstance(ml_sum, dict) else []) or []
                sectors = [
                    {"name": s["s"], "turnover": round(_f(s.get("t")), 2), "volume": int(_f(s.get("q")))}
                    for s in sectors_raw if s.get("s")
                ]

                q_list = list(self.quotes.values())
                adv = sum(1 for x in q_list if x["change"] > 0)
                dec = sum(1 for x in q_list if x["change"] < 0)
                unc = sum(1 for x in q_list if x["change"] == 0)

                def clean_quote(x: dict) -> dict:
                    return {k: x.get(k) for k in (
                        "symbol", "name", "sector", "ltp", "change", "changePct",
                        "open", "high", "low", "prevClose", "volume", "turnover",
                    )}

                top_gainers = [clean_quote(x) for x in sorted(q_list, key=lambda r: r["changePct"], reverse=True)[:10]]
                top_losers = [clean_quote(x) for x in sorted(q_list, key=lambda r: r["changePct"])[:10]]
                top_turnover = [clean_quote(x) for x in sorted(q_list, key=lambda r: _f(r.get("turnover")), reverse=True)[:10]]

                # Market sentiment combining breadth, index trend, and news tone
                sentiment = self._compute_market_sentiment(adv, dec, idx_pct, self.nepse_candles)

                as_of = iso(now_npt())
                self.market_summary = {
                    "asOf": as_of,
                    "marketOpen": is_market_open(),
                    "index": {
                        "name": "NEPSE",
                        "value": round(idx_val, 2),
                        "change": idx_chg,
                        "changePct": idx_pct,
                        "high52w": idx_h52,
                        "low52w": idx_l52,
                    },
                    "turnover": round(_f(overall.get("t")), 2),
                    "volume": int(_f(overall.get("q"))),
                    "transactions": int(_f(overall.get("tn"))),
                    "scripsTraded": int(_f(overall.get("st"), len(q_list))),
                    "marketCap": round(_f(overall.get("mc")), 2),
                    "floatCap": round(_f(overall.get("fc")), 2),
                    "advancers": adv,
                    "decliners": dec,
                    "unchanged": unc,
                    "topGainers": top_gainers,
                    "topLosers": top_losers,
                    "topTurnover": top_turnover,
                    "sectors": sectors,
                    "sentiment": sentiment,
                }
                self.last_market_update = as_of
                cache.put("market_summary", self.market_summary)
                log.info("Refreshed market: NEPSE=%.2f (%+.2f%%), %d stocks", idx_val, idx_pct, len(self.quotes))
            except Exception as e:
                log.exception("refresh_market failed: %s", e)

    def _compute_market_sentiment(
        self, adv: int, dec: int, idx_pct: float, candles: list[dict]
    ) -> dict[str, Any]:
        score = 0.0
        reasons: list[str] = []
        total = adv + dec
        if total > 0:
            breadth = (adv - dec) / total
            score += breadth * 45.0
            if breadth > 0.15:
                reasons.append(f"Broad buying strength: {adv} advancers vs {dec} decliners")
            elif breadth < -0.15:
                reasons.append(f"Broad selling pressure: {dec} decliners vs {adv} advancers")
            else:
                reasons.append(f"Balanced market breadth ({adv} up, {dec} down)")

        if idx_pct >= 0.4:
            score += 20.0
            reasons.append(f"NEPSE index gained {idx_pct:+.2f}% in the latest session")
        elif idx_pct <= -0.4:
            score -= 20.0
            reasons.append(f"NEPSE index slipped {idx_pct:+.2f}% in the latest session")

        if len(candles) >= 20:
            closes = [c["close"] for c in candles[-50:]]
            sma20 = float(np.mean(closes[-20:]))
            last = closes[-1]
            if last > sma20:
                score += 18.0
                reasons.append(f"Index ({last:,.1f}) is above its 20-day average ({sma20:,.1f})")
            else:
                score -= 18.0
                reasons.append(f"Index ({last:,.1f}) is below its 20-day average ({sma20:,.1f})")

        if self.news_items:
            ns = float(np.mean([float(n.get("_sentimentScore", 0.0)) for n in self.news_items[:20]]))
            score += ns * 25.0
            if ns > 0.12:
                reasons.append("Recent NEPSE headlines carry an upbeat tone")
            elif ns < -0.12:
                reasons.append("Recent market headlines reflect cautious sentiment")

        score = round(max(-100.0, min(100.0, score)), 1)
        label = "Bullish" if score >= 15 else ("Bearish" if score <= -15 else "Neutral")
        return {"label": label, "score": score, "reasons": reasons[:4]}

    async def refresh_news(self) -> None:
        try:
            known = set(self.companies) | set(self.quotes)
            name_map = {s: (self.companies.get(s, {}).get("name") or self.quotes.get(s, {}).get("name") or "") for s in known}
            items = await news_mod.fetch_all_news(known, name_map)
            if items:
                self.news_items = items
                self.last_news_update = iso(now_npt())
                cache.put("news_all", items)
                cache.put("news_updated_at", self.last_news_update)
                log.info("Refreshed news: %d articles", len(items))
        except Exception as e:
            log.warning("refresh_news failed: %s", e)

    # ------------------------------------------------------------------ on-demand per-stock
    async def get_candles(self, symbol: str, force: bool = False) -> list[dict]:
        sym = symbol.upper()
        key = f"history_{sym}"
        max_age = 300 if is_market_open() else 14400
        if not force:
            cached = cache.get(key, max_age_sec=max_age)
            if isinstance(cached, list) and cached:
                return cached
        candles = await sources.ml_history(sym)
        if candles:
            cache.put(key, candles)
            return candles
        return cache.get(key) or []

    async def get_fundamentals(self, symbol: str, force: bool = False) -> dict[str, Any] | None:
        sym = symbol.upper()
        key = f"fund_{sym}"
        if not force:
            cached = cache.get(key, max_age_sec=43200)
            if isinstance(cached, dict):
                return cached
        try:
            detail = await sources.ml_company_detail(sym)
            if detail.get("sector"):
                if sym in self.companies:
                    self.companies[sym]["sector"] = detail["sector"]
                if sym in self.quotes:
                    self.quotes[sym]["sector"] = detail["sector"]
            cache.put(key, detail)
            return detail
        except Exception as e:
            log.warning("get_fundamentals(%s) failed: %s", sym, e)
            return cache.get(key)

    async def get_stock_detail(self, symbol: str) -> dict[str, Any]:
        sym = symbol.upper()
        candles, fund = await asyncio.gather(self.get_candles(sym), self.get_fundamentals(sym))
        if not candles and sym not in self.quotes:
            raise KeyError(f"Unknown stock symbol: {sym}")

        q = dict(self.quotes.get(sym) or {})
        if not q and candles:
            last = candles[-1]
            prev = candles[-2] if len(candles) >= 2 else last
            chg = round(last["close"] - prev["close"], 2)
            chg_pct = round((chg / prev["close"] * 100.0) if prev["close"] else 0.0, 2)
            q = {
                "symbol": sym,
                "name": (fund or {}).get("name") or self.companies.get(sym, {}).get("name") or sym,
                "sector": (fund or {}).get("sector"),
                "ltp": last["close"], "change": chg, "changePct": chg_pct,
                "open": last["open"], "high": last["high"], "low": last["low"],
                "prevClose": prev["close"], "volume": int(last["volume"]), "turnover": None,
            }
        elif fund and fund.get("sector") and not q.get("sector"):
            q["sector"] = fund["sector"]

        quote_clean = {k: q.get(k) for k in (
            "symbol", "name", "sector", "ltp", "change", "changePct",
            "open", "high", "low", "prevClose", "volume", "turnover",
        )}

        # Compute 52-week stats from candles
        w52 = _slice_days(candles, 365) if candles else []
        if w52:
            hi_c = max(w52, key=lambda x: x["high"])
            lo_c = min(w52, key=lambda x: x["low"])
            h52, l52 = float(hi_c["high"]), float(lo_c["low"])
            first_c, last_c = float(w52[0]["close"]), float(w52[-1]["close"])
            ret52 = ((last_c / first_c - 1.0) * 100.0) if first_c > 0 else 0.0
            avg_vol = int(np.mean([c["volume"] for c in w52]))
            closes = pd.Series([c["close"] for c in w52], dtype=float)
            lrets = np.log(closes / closes.shift(1)).dropna()
            vol_pct = float(lrets.std(ddof=1) * math.sqrt(240) * 100.0) if len(lrets) >= 5 else 0.0
            pos_pct = ((last_c - l52) / (h52 - l52) * 100.0) if h52 > l52 else 50.0
            stats52 = {
                "high": round(h52, 2),
                "low": round(l52, 2),
                "highDate": hi_c["time"],
                "lowDate": lo_c["time"],
                "changePct": round(ret52, 2),
                "avgVolume": avg_vol,
                "volatilityPct": round(vol_pct, 1),
                "positionPct": round(max(0.0, min(100.0, pos_pct)), 1),
            }
        else:
            ltp = float(quote_clean.get("ltp") or 0.0)
            stats52 = {
                "high": ltp, "low": ltp, "highDate": "", "lowDate": "",
                "changePct": 0.0, "avgVolume": 0, "volatilityPct": 0.0, "positionPct": 50.0,
            }

        fundamentals_out = None
        if fund:
            mcap = fund.get("marketCap")
            if mcap is None and fund.get("sharesOutstanding") and quote_clean.get("ltp"):
                mcap = round(float(fund["sharesOutstanding"]) * float(quote_clean["ltp"]), 2)
            fundamentals_out = {
                "sector": fund.get("sector"),
                "sharesOutstanding": fund.get("sharesOutstanding"),
                "marketCap": mcap,
                "eps": fund.get("eps"),
                "epsPeriod": fund.get("epsPeriod"),
                "pe": fund.get("pe"),
                "bookValue": fund.get("bookValue"),
                "pbv": fund.get("pbv"),
                "dividendPct": fund.get("dividendPct"),
                "dividendPeriod": fund.get("dividendPeriod"),
                "oneYearYield": fund.get("oneYearYield"),
                "avg120": fund.get("avg120"),
                "avg180": fund.get("avg180"),
            }

        return {"quote": quote_clean, "fundamentals": fundamentals_out, "stats52w": stats52}

    async def get_stock_history_with_indicators(self, symbol: str, days: int = 365) -> dict[str, Any]:
        sym = symbol.upper()
        candles = await self.get_candles(sym)
        if not candles:
            raise KeyError(f"No history available for {sym}")
        df_full = indicators.add_indicators(indicators.to_frame(candles))
        # Slice AFTER computing SMA200 so 52W chart has full SMA200 values!
        cutoff = (now_npt() - pd.Timedelta(days=days)).strftime("%Y-%m-%d")
        mask = df_full.index >= pd.Timestamp(cutoff)
        df = df_full.loc[mask] if mask.sum() >= 10 else df_full.tail(min(len(df_full), max(days, 30)))

        out_candles = [
            {
                "time": idx.strftime("%Y-%m-%d"),
                "open": round(float(r["open"]), 2),
                "high": round(float(r["high"]), 2),
                "low": round(float(r["low"]), 2),
                "close": round(float(r["close"]), 2),
                "volume": int(r["volume"]),
            }
            for idx, r in df.iterrows()
        ]
        ind = {
            "sma20": indicators.series_or_none(df["sma20"]),
            "sma50": indicators.series_or_none(df["sma50"]),
            "sma200": indicators.series_or_none(df["sma200"]),
            "ema12": indicators.series_or_none(df["ema12"]),
            "ema26": indicators.series_or_none(df["ema26"]),
            "rsi14": indicators.series_or_none(df["rsi14"]),
            "macd": indicators.series_or_none(df["macd"]),
            "macdSignal": indicators.series_or_none(df["macdSignal"]),
            "macdHist": indicators.series_or_none(df["macdHist"]),
            "bbUpper": indicators.series_or_none(df["bbUpper"]),
            "bbMiddle": indicators.series_or_none(df["bbMiddle"]),
            "bbLower": indicators.series_or_none(df["bbLower"]),
        }
        return {"symbol": sym, "candles": out_candles, "indicators": ind}

    async def get_company_news(self, symbol: str) -> list[dict[str, Any]]:
        sym = symbol.upper()
        matched = [n for n in self.news_items if sym in (n.get("symbols") or [])]
        if len(matched) >= 3:
            return matched
        key = f"news_sym_{sym}"
        extra = cache.get(key, max_age_sec=1800)
        if not isinstance(extra, list):
            known = set(self.companies) | set(self.quotes)
            name_map = {s: (self.companies.get(s, {}).get("name") or "") for s in known}
            extra = await news_mod.fetch_company_news(sym, known, name_map)
            cache.put(key, extra)
        seen = {n["id"] for n in matched}
        for it in extra:
            if it["id"] not in seen:
                matched.append(it)
        return matched

    async def get_prediction(self, symbol: str) -> dict[str, Any]:
        sym = symbol.upper()
        candles, fund = await asyncio.gather(self.get_candles(sym), self.get_fundamentals(sym))
        if not candles or len(candles) < 15:
            raise KeyError(f"Insufficient price history to predict {sym}")
        df = indicators.to_frame(candles)

        comp_news = await self.get_company_news(sym)

        mkt_sent = float(((self.market_summary or {}).get("sentiment") or {}).get("score") or 0.0)
        pred = predictor.predict_stock(
            sym, df, fundamentals=fund, company_news=comp_news, market_sentiment_score=mkt_sent
        )

        # Cache latest signal summary into signals map so screener & stock list stay enriched
        q = self.quotes.get(sym, {})
        top_reason = pred["reasons"][0]["factor"] if pred["reasons"] else "Technical analysis"
        self.signals[sym] = {
            "symbol": sym,
            "name": q.get("name") or (fund or {}).get("name") or sym,
            "sector": q.get("sector") or (fund or {}).get("sector"),
            "ltp": q.get("ltp") or pred["price"],
            "changePct": q.get("changePct") or 0.0,
            "action": pred["action"],
            "score": pred["score"],
            "confidence": pred["confidence"],
            "topReason": top_reason,
        }
        return pred

    # ------------------------------------------------------------------ daily self-training & batch scan
    async def run_daily_training_and_scan(self, max_stocks: int | None = None) -> dict[str, Any]:
        """Download/refresh top liquid stocks, retrain the ML model, and score all signals."""
        if self._batch_running:
            return {"status": "already_running"}
        self._batch_running = True
        try:
            if not self.quotes:
                await self.refresh_market()
            if not self.news_items:
                await self.refresh_news()

            # Rank stocks by turnover so the most active NEPSE scrips are always covered first
            ranked = sorted(
                self.quotes.values(),
                key=lambda r: _f(r.get("turnover"), 0.0),
                reverse=True,
            )
            limit = max_stocks if max_stocks is not None else (config.BATCH_LIMIT or 90)
            targets = [r["symbol"] for r in ranked[:limit]]
            log.info("Daily AI batch starting for %d stocks...", len(targets))

            histories: dict[str, pd.DataFrame] = {}
            for sym in targets:
                try:
                    candles = await self.get_candles(sym)
                    if len(candles) >= 30:
                        histories[sym] = indicators.to_frame(candles)
                except Exception as e:
                    log.debug("Batch history skip %s: %s", sym, e)

            # Retrain ML model on fresh cross-sectional histories
            bundle = await asyncio.to_thread(ml_model.train_from_histories, histories)

            # Score all stocks with histories
            mkt_sent = float(((self.market_summary or {}).get("sentiment") or {}).get("score") or 0.0)
            new_signals: dict[str, dict[str, Any]] = {}
            for sym, df in histories.items():
                try:
                    fund = cache.get(f"fund_{sym}")
                    comp_news = [n for n in self.news_items if sym in (n.get("symbols") or [])]
                    pred = predictor.predict_stock(
                        sym, df, fundamentals=fund, company_news=comp_news,
                        market_sentiment_score=mkt_sent, model=bundle,
                    )
                    q = self.quotes.get(sym, {})
                    top_reason = pred["reasons"][0]["factor"] if pred["reasons"] else "Technical signal"
                    new_signals[sym] = {
                        "symbol": sym,
                        "name": q.get("name") or sym,
                        "sector": q.get("sector") or (fund or {}).get("sector"),
                        "ltp": q.get("ltp") or pred["price"],
                        "changePct": q.get("changePct") or 0.0,
                        "action": pred["action"],
                        "score": pred["score"],
                        "confidence": pred["confidence"],
                        "topReason": top_reason,
                    }
                except Exception as e:
                    log.debug("Signal score failed for %s: %s", sym, e)

            self.signals.update(new_signals)
            self.last_signals_update = iso(now_npt())
            cache.put("signals_batch", {"asOf": self.last_signals_update, "items": self.signals})
            log.info(
                "Daily AI batch done: %d signals updated, model acc=%s",
                len(self.signals),
                f"{bundle.backtest_accuracy*100:.1f}%" if bundle.backtest_accuracy else "n/a",
            )
            return {
                "status": "ok",
                "stocksScanned": len(histories),
                "signalsCount": len(self.signals),
                "backtestAccuracy": bundle.backtest_accuracy,
            }
        finally:
            self._batch_running = False

    # ------------------------------------------------------------------ query helpers
    def search(self, query: str, limit: int = 20) -> list[dict[str, Any]]:
        q = (query or "").strip().lower()
        if not q:
            # Return top turnover symbols as suggestions
            top = sorted(self.quotes.values(), key=lambda r: _f(r.get("turnover")), reverse=True)[:limit]
            return [{"symbol": r["symbol"], "name": r["name"], "sector": r.get("sector")} for r in top]

        # Combine companies + quotes
        pool: dict[str, dict[str, Any]] = {}
        for sym, c in self.companies.items():
            pool[sym] = {"symbol": sym, "name": c.get("name") or sym, "sector": c.get("sector")}
        for sym, r in self.quotes.items():
            pool[sym] = {"symbol": sym, "name": r.get("name") or pool.get(sym, {}).get("name") or sym, "sector": r.get("sector") or pool.get(sym, {}).get("sector")}

        exact, prefix, sym_sub, name_sub = [], [], [], []
        for item in pool.values():
            sl = item["symbol"].lower()
            nl = item["name"].lower()
            if sl == q:
                exact.append(item)
            elif sl.startswith(q):
                prefix.append(item)
            elif q in sl:
                sym_sub.append(item)
            elif q in nl:
                name_sub.append(item)
        ordered = exact + sorted(prefix, key=lambda x: x["symbol"]) + sorted(sym_sub, key=lambda x: x["symbol"]) + sorted(name_sub, key=lambda x: x["symbol"])
        return ordered[:limit]

    def list_stocks(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for sym, q in sorted(self.quotes.items()):
            sig = self.signals.get(sym)
            sig_summary = (
                {"action": sig["action"], "score": sig["score"], "confidence": sig["confidence"]}
                if sig else None
            )
            out.append({
                "symbol": q["symbol"],
                "name": q["name"],
                "sector": q.get("sector"),
                "ltp": q["ltp"],
                "change": q["change"],
                "changePct": q["changePct"],
                "open": q.get("open"),
                "high": q.get("high"),
                "low": q.get("low"),
                "prevClose": q.get("prevClose"),
                "volume": q["volume"],
                "turnover": q.get("turnover"),
                "high52w": q.get("high52w"),
                "low52w": q.get("low52w"),
                "signal": sig_summary,
            })
        return out

    def list_signals(self, action: str | None = None, limit: int = 50) -> dict[str, Any]:
        items = list(self.signals.values())
        if action:
            act = action.strip().upper()
            if act == "BUY":
                items = [x for x in items if x["action"] in ("BUY", "STRONG BUY")]
            elif act == "SELL":
                items = [x for x in items if x["action"] in ("SELL", "STRONG SELL")]
            else:
                items = [x for x in items if x["action"] == act]
        # Sort by |score| descending (strongest conviction first), or score desc for BUY / asc for SELL
        if action and action.strip().upper() == "SELL":
            items.sort(key=lambda x: x["score"])
        elif action and action.strip().upper() == "BUY":
            items.sort(key=lambda x: x["score"], reverse=True)
        else:
            items.sort(key=lambda x: abs(x["score"]), reverse=True)

        bundle = ml_model.load_model()
        return {
            "asOf": self.last_signals_update,
            "model": {
                "backtestAccuracy": round(bundle.backtest_accuracy * 100, 1) if bundle.backtest_accuracy is not None else None,
                "trainedAt": bundle.trained_at,
            },
            "items": items[:limit],
        }

    def save_feedback(self, message: str, contact: str | None = None) -> None:
        entry = {"ts": iso(now_npt()), "message": message.strip(), "contact": (contact or "").strip() or None}
        with FEEDBACK_FILE.open("a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")

    def list_feedback(self) -> list[dict[str, Any]]:
        if not FEEDBACK_FILE.exists():
            return []
        out = []
        for line in FEEDBACK_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line:
                try:
                    out.append(json.loads(line))
                except Exception:
                    pass
        return out

    def agent_status(self) -> dict[str, Any]:
        bundle = ml_model.load_model()
        changelog = ""
        if config.CHANGELOG_FILE.exists():
            changelog = config.CHANGELOG_FILE.read_text(encoding="utf-8")
        return {
            "model": {
                "backtestAccuracy": round(bundle.backtest_accuracy * 100, 1) if bundle.backtest_accuracy is not None else None,
                "trainedAt": bundle.trained_at,
                "samples": bundle.samples,
                "weights": bundle.default_weights(),
            },
            "changelog": changelog,
            "feedbackCount": len(self.list_feedback()),
        }


store = MarketStore()
