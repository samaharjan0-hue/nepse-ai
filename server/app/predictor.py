"""Explainable AI Buy/Sell Predictor & Multi-Horizon Outcome Simulator for NEPSE.

Combines four transparent pillars:
  1. Technical & Price-Action Rules (Trend, Momentum, Volatility, Volume, 52W structure)
  2. Self-Trained Machine Learning Classifier (HistGradientBoostingClassifier)
  3. Fundamentals (P/E, EPS, PBV, Dividend yield)
  4. Daily News Sentiment (company-specific + broader NEPSE market mood)

Produces:
  - Action (STRONG BUY / BUY / HOLD / SELL / STRONG SELL), score (-100..100), confidence
  - Plain-English summary + detailed `reasons` list sorted by impact
  - Concrete trade plan (entry zone, ATR/support-based stop-loss, Target 1 & 2, R:R, risk level)
  - Possible Outcomes across 1 Week, 1 Month, 3 Months (P10..P90 + probabilities) and 60-day fan paths
"""
from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from . import config
from .indicators import add_indicators, find_levels, make_features
from .ml_model import ModelBundle, load_model
from .timeutil import iso, now_npt


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _action_from_score(score: float) -> str:
    if score >= 45:
        return "STRONG BUY"
    if score >= 18:
        return "BUY"
    if score <= -45:
        return "STRONG SELL"
    if score <= -18:
        return "SELL"
    return "HOLD"


def _reason(
    factor: str,
    category: str,
    signal: str,
    impact: float,
    detail: str,
) -> dict[str, Any]:
    return {
        "factor": factor,
        "category": category,
        "signal": signal,
        "impact": round(impact, 1),
        "detail": detail,
    }


def _evaluate_technicals(df: pd.DataFrame) -> tuple[float, list[dict[str, Any]]]:
    reasons: list[dict[str, Any]] = []
    score = 0.0
    last = df.iloc[-1]
    prev = df.iloc[-2] if len(df) >= 2 else last
    price = float(last["close"])

    # 1. Trend: Price vs SMA20 / SMA50 / SMA200
    sma20, sma50, sma200 = last.get("sma20"), last.get("sma50"), last.get("sma200")
    if pd.notna(sma20) and pd.notna(sma50):
        if price > sma20 > sma50:
            imp = 18.0
            score += imp
            reasons.append(_reason(
                "Strong bullish trend alignment",
                "Trend", "bullish", imp,
                f"Price (Rs. {price:,.1f}) is trading above both 20-day (Rs. {sma20:,.1f}) and 50-day (Rs. {sma50:,.1f}) moving averages, confirming upward momentum.",
            ))
        elif price < sma20 < sma50:
            imp = -18.0
            score += imp
            reasons.append(_reason(
                "Bearish moving-average alignment",
                "Trend", "bearish", imp,
                f"Price (Rs. {price:,.1f}) sits below both 20-day (Rs. {sma20:,.1f}) and 50-day (Rs. {sma50:,.1f}) averages, signaling sustained selling pressure.",
            ))
        elif price > sma20:
            imp = 8.0
            score += imp
            reasons.append(_reason(
                "Short-term rebound above 20-day average",
                "Trend", "bullish", imp,
                f"Price reclaimed its 20-day average (Rs. {sma20:,.1f}), suggesting buyers are stepping in short-term.",
            ))
        elif price < sma20:
            imp = -8.0
            score += imp
            reasons.append(_reason(
                "Trading below 20-day average",
                "Trend", "bearish", imp,
                f"Price slipped under its 20-day average (Rs. {sma20:,.1f}), showing fading near-term momentum.",
            ))

    if pd.notna(sma50) and pd.notna(sma200):
        if sma50 > sma200:
            imp = 14.0
            score += imp
            reasons.append(_reason(
                "Golden-cross structure (SMA50 > SMA200)",
                "Trend", "bullish", imp,
                f"50-day average (Rs. {sma50:,.1f}) is above the 200-day average (Rs. {sma200:,.1f}), reflecting a healthy long-term uptrend.",
            ))
        else:
            imp = -14.0
            score += imp
            reasons.append(_reason(
                "Death-cross structure (SMA50 < SMA200)",
                "Trend", "bearish", imp,
                f"50-day average (Rs. {sma50:,.1f}) remains below the 200-day average (Rs. {sma200:,.1f}), keeping the broader trend cautious.",
            ))

    # 2. Momentum: RSI(14)
    rsi14 = last.get("rsi14")
    if pd.notna(rsi14):
        if rsi14 <= 30:
            imp = 18.0
            score += imp
            reasons.append(_reason(
                f"Oversold RSI ({rsi14:.1f})",
                "Momentum", "bullish", imp,
                f"14-day RSI at {rsi14:.1f} is in oversold territory (<30), where NEPSE stocks frequently stage technical bounces.",
            ))
        elif rsi14 >= 72:
            imp = -18.0
            score += imp
            reasons.append(_reason(
                f"Overbought RSI ({rsi14:.1f})",
                "Momentum", "bearish", imp,
                f"14-day RSI at {rsi14:.1f} is stretched (>72), raising the risk of short-term profit-booking.",
            ))
        elif 52 <= rsi14 < 68:
            imp = 9.0
            score += imp
            reasons.append(_reason(
                f"Healthy bullish RSI ({rsi14:.1f})",
                "Momentum", "bullish", imp,
                f"RSI at {rsi14:.1f} shows steady buying demand without being overextended.",
            ))
        elif 32 < rsi14 <= 44:
            imp = -7.0
            score += imp
            reasons.append(_reason(
                f"Weak momentum RSI ({rsi14:.1f})",
                "Momentum", "bearish", imp,
                f"RSI at {rsi14:.1f} sits in the lower half, showing sellers still have the upper hand.",
            ))

    # 3. Momentum: MACD crossover / histogram
    macd, sig, hist = last.get("macd"), last.get("macdSignal"), last.get("macdHist")
    prev_hist = prev.get("macdHist")
    if pd.notna(macd) and pd.notna(sig) and pd.notna(hist):
        if pd.notna(prev_hist) and prev_hist <= 0 < hist:
            imp = 15.0
            score += imp
            reasons.append(_reason(
                "Fresh bullish MACD crossover",
                "Momentum", "bullish", imp,
                "MACD just crossed above its signal line, a classic early-entry momentum trigger.",
            ))
        elif pd.notna(prev_hist) and prev_hist >= 0 > hist:
            imp = -15.0
            score += imp
            reasons.append(_reason(
                "Fresh bearish MACD crossover",
                "Momentum", "bearish", imp,
                "MACD just crossed below its signal line, warning of downward momentum acceleration.",
            ))
        elif macd > sig and hist > 0:
            imp = 8.0
            score += imp
            reasons.append(_reason(
                "Positive MACD momentum",
                "Momentum", "bullish", imp,
                f"MACD ({macd:.2f}) stays above signal ({sig:.2f}), supporting continued upside.",
            ))
        elif macd < sig and hist < 0:
            imp = -8.0
            score += imp
            reasons.append(_reason(
                "Negative MACD momentum",
                "Momentum", "bearish", imp,
                f"MACD ({macd:.2f}) trails its signal ({sig:.2f}), pointing to weak trend energy.",
            ))

    # 4. Volatility: Bollinger Band position
    bb_u, bb_l = last.get("bbUpper"), last.get("bbLower")
    if pd.notna(bb_u) and pd.notna(bb_l) and bb_u > bb_l:
        pct_b = (price - bb_l) / (bb_u - bb_l)
        if pct_b <= 0.08:
            imp = 11.0
            score += imp
            reasons.append(_reason(
                "Near lower Bollinger Band",
                "Volatility", "bullish", imp,
                f"Price is hugging the lower Bollinger Band (Rs. {bb_l:,.1f}), indicating a stretched dip with mean-reversion upside.",
            ))
        elif pct_b >= 0.94:
            imp = -10.0
            score += imp
            reasons.append(_reason(
                "Extended near upper Bollinger Band",
                "Volatility", "bearish", imp,
                f"Price is pressing the upper Bollinger Band (Rs. {bb_u:,.1f}), leaving limited room before a pullback.",
            ))

    # 5. Volume confirmation
    vol, vol_avg = last.get("volume", 0.0), last.get("volAvg20")
    day_chg = (price / float(prev["close"]) - 1.0) if float(prev["close"]) > 0 else 0.0
    if pd.notna(vol_avg) and vol_avg > 0:
        ratio = vol / vol_avg
        if ratio >= 1.5 and day_chg > 0.005:
            imp = 12.0
            score += imp
            reasons.append(_reason(
                f"High-volume accumulation ({ratio:.1f}x avg)",
                "Volume", "bullish", imp,
                f"Volume surged to {ratio:.1f}x the 20-day average on an up day (+{day_chg*100:.1f}%), confirming institutional/strong buyer interest.",
            ))
        elif ratio >= 1.5 and day_chg < -0.005:
            imp = -12.0
            score += imp
            reasons.append(_reason(
                f"High-volume distribution ({ratio:.1f}x avg)",
                "Volume", "bearish", imp,
                f"Heavy selling volume ({ratio:.1f}x average) accompanied a {day_chg*100:.1f}% drop, signaling supply overhang.",
            ))

    # 6. 52-Week Range Position
    h52, l52 = last.get("high52"), last.get("low52")
    if pd.notna(h52) and pd.notna(l52) and h52 > l52:
        pos52 = (price - l52) / (h52 - l52)
        if pos52 <= 0.22:
            imp = 9.0
            score += imp
            reasons.append(_reason(
                f"Value zone near 52-week low ({pos52*100:.0f}% of range)",
                "52-Week", "bullish", imp,
                f"Trading near its 52-week low of Rs. {l52:,.1f} (high Rs. {h52:,.1f}), offering an attractive risk-reward base if support holds.",
            ))
        elif pos52 >= 0.92:
            imp = -6.0
            score += imp
            reasons.append(_reason(
                f"Near 52-week peak ({pos52*100:.0f}% of range)",
                "52-Week", "bearish", imp,
                f"Hovering close to its 52-week high of Rs. {h52:,.1f}, where prior supply often triggers consolidation.",
            ))
        else:
            reasons.append(_reason(
                f"Mid-range in 52-week channel ({pos52*100:.0f}%)",
                "52-Week", "neutral", 0.0,
                f"Price sits comfortably between its 52-week low (Rs. {l52:,.1f}) and high (Rs. {h52:,.1f}).",
            ))

    return _clamp(score, -100.0, 100.0), reasons


def _evaluate_fundamentals(fundamentals: dict[str, Any] | None) -> tuple[float, list[dict[str, Any]]]:
    if not fundamentals:
        return 0.0, []
    score = 0.0
    reasons: list[dict[str, Any]] = []

    pe = fundamentals.get("pe")
    eps = fundamentals.get("eps")
    pbv = fundamentals.get("pbv")
    div = fundamentals.get("dividendPct")

    if eps is not None:
        if eps > 25:
            imp = 18.0
            score += imp
            reasons.append(_reason(
                f"Strong earnings power (EPS Rs. {eps:.2f})",
                "Fundamentals", "bullish", imp,
                f"Solid EPS of Rs. {eps:.2f} shows healthy profitability supporting share value.",
            ))
        elif eps < 0:
            imp = -25.0
            score += imp
            reasons.append(_reason(
                f"Negative earnings (EPS Rs. {eps:.2f})",
                "Fundamentals", "bearish", imp,
                f"Company is currently posting negative EPS (Rs. {eps:.2f}), increasing fundamental downside risk.",
            ))

    if pe is not None and pe > 0:
        if pe <= 18:
            imp = 20.0
            score += imp
            reasons.append(_reason(
                f"Attractive valuation (P/E {pe:.1f}x)",
                "Fundamentals", "bullish", imp,
                f"A P/E multiple of {pe:.1f}x is reasonably priced relative to typical NEPSE valuations.",
            ))
        elif pe >= 45:
            imp = -18.0
            score += imp
            reasons.append(_reason(
                f"Expensive valuation (P/E {pe:.1f}x)",
                "Fundamentals", "bearish", imp,
                f"Trading at {pe:.1f}x earnings leaves little margin of safety if growth slows.",
            ))

    if pbv is not None and pbv > 0:
        if pbv <= 1.8:
            imp = 14.0
            score += imp
            reasons.append(_reason(
                f"Low Price-to-Book ({pbv:.2f}x)",
                "Fundamentals", "bullish", imp,
                f"PBV of {pbv:.2f}x means the stock trades close to its net asset value.",
            ))
        elif pbv >= 5.5:
            imp = -12.0
            score += imp
            reasons.append(_reason(
                f"High Price-to-Book ({pbv:.2f}x)",
                "Fundamentals", "bearish", imp,
                f"PBV of {pbv:.2f}x is richly valued relative to book equity.",
            ))

    if div is not None and div > 0:
        if div >= 12:
            imp = 14.0
            score += imp
            reasons.append(_reason(
                f"Generous dividend history ({div:.1f}%)",
                "Fundamentals", "bullish", imp,
                f"Recent dividend/bonus payout of {div:.1f}% rewards long-term holders and attracts demand before book-close.",
            ))

    return _clamp(score, -100.0, 100.0), reasons


def _evaluate_news(
    symbol: str,
    company_news: list[dict[str, Any]],
    market_sentiment_score: float,
) -> tuple[float, list[dict[str, Any]]]:
    reasons: list[dict[str, Any]] = []
    if company_news:
        scores = [float(n.get("_sentimentScore", 0.0)) for n in company_news[:8]]
        avg = float(np.mean(scores)) if scores else 0.0
        pos_cnt = sum(1 for n in company_news[:8] if n.get("sentiment") == "positive")
        neg_cnt = sum(1 for n in company_news[:8] if n.get("sentiment") == "negative")
        news_score = _clamp(avg * 100.0 * 0.75 + market_sentiment_score * 0.25, -100.0, 100.0)
        if news_score >= 15:
            reasons.append(_reason(
                f"Positive news flow ({pos_cnt} bullish headlines)",
                "News", "bullish", round(news_score * 0.2, 1),
                f"Recent headlines mentioning {symbol} lean positive ({pos_cnt} positive vs {neg_cnt} negative), supporting investor sentiment.",
            ))
        elif news_score <= -15:
            reasons.append(_reason(
                f"Cautious news flow ({neg_cnt} negative headlines)",
                "News", "bearish", round(news_score * 0.2, 1),
                f"Recent news mentioning {symbol} carries a cautious tone ({neg_cnt} negative vs {pos_cnt} positive).",
            ))
        else:
            reasons.append(_reason(
                "Neutral company news sentiment",
                "News", "neutral", 0.0,
                f"{len(company_news[:8])} recent articles found for {symbol} with balanced tone.",
            ))
        return news_score, reasons

    # Fall back gently to overall NEPSE market news sentiment
    ms = _clamp(market_sentiment_score * 0.5, -40.0, 40.0)
    if abs(ms) >= 12:
        sig = "bullish" if ms > 0 else "bearish"
        reasons.append(_reason(
            f"Broader NEPSE news is {'upbeat' if ms > 0 else 'cautious'}",
            "News", sig, round(ms * 0.15, 1),
            "No breaking company-specific headlines; overall Nepal stock market news sentiment provides mild context.",
        ))
    return ms, reasons


def _simulate_outcomes(
    df: pd.DataFrame,
    price: float,
    score: float,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Generate realistic multi-horizon outcome distributions (P10..P90) and 60-day fan chart."""
    log_rets = np.log(df["close"] / df["close"].shift(1)).dropna()
    recent = log_rets.tail(250)
    if len(recent) < 10:
        daily_mu = 0.0
        daily_sigma = 0.02
    else:
        hist_mu = float(recent.mean())
        daily_sigma = float(recent.std(ddof=1))
        daily_sigma = _clamp(daily_sigma, 0.008, 0.055)
        # Blend historical drift with signal-implied modest drift (capped so forecasts stay realistic)
        signal_annual_tilt = (score / 100.0) * 0.28
        daily_mu = 0.35 * _clamp(hist_mu, -0.002, 0.002) + 0.65 * (signal_annual_tilt / 240.0)

    # Analytical log-normal quantiles + normal CDF probabilities (deterministic, super fast, smooth)
    z_map = {"p10": -1.2816, "p25": -0.6745, "p50": 0.0, "p75": 0.6745, "p90": 1.2816}

    def norm_cdf(x: float) -> float:
        return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))

    def price_at(day: int, z: float) -> float:
        if day == 0:
            return round(price, 2)
        mean_log = (daily_mu - 0.5 * daily_sigma * daily_sigma) * day
        std_log = daily_sigma * math.sqrt(day)
        return round(max(1.0, price * math.exp(mean_log + z * std_log)), 2)

    scenarios: list[dict[str, Any]] = []
    for label, days in (("1 Week", 5), ("1 Month", 21), ("3 Months", 60)):
        mean_log = (daily_mu - 0.5 * daily_sigma * daily_sigma) * days
        std_log = max(1e-6, daily_sigma * math.sqrt(days))
        prob_up = (1.0 - norm_cdf((0.0 - mean_log) / std_log)) * 100.0
        prob_up5 = (1.0 - norm_cdf((math.log(1.05) - mean_log) / std_log)) * 100.0
        prob_dn5 = norm_cdf((math.log(0.95) - mean_log) / std_log) * 100.0
        base = price_at(days, 0.0)
        exp_ret = (math.exp(daily_mu * days) - 1.0) * 100.0
        scenarios.append({
            "horizon": label,
            "days": days,
            "bear": price_at(days, z_map["p10"]),
            "p25": price_at(days, z_map["p25"]),
            "base": base,
            "p75": price_at(days, z_map["p75"]),
            "bull": price_at(days, z_map["p90"]),
            "probUp": round(prob_up, 1),
            "probUp5": round(prob_up5, 1),
            "probDown5": round(prob_dn5, 1),
            "expectedReturnPct": round(exp_ret, 2),
        })

    # 60-day fan chart paths (every trading day 0..60)
    paths = [
        {
            "day": d,
            "p10": price_at(d, z_map["p10"]),
            "p25": price_at(d, z_map["p25"]),
            "p50": price_at(d, z_map["p50"]),
            "p75": price_at(d, z_map["p75"]),
            "p90": price_at(d, z_map["p90"]),
        }
        for d in range(0, 61)
    ]
    return scenarios, paths


def _build_trade_plan(
    price: float,
    atr14: float,
    action: str,
    supports: list[float],
    resistances: list[float],
    volatility_pct: float,
) -> dict[str, Any]:
    atr_val = atr14 if (atr14 and not math.isnan(atr14) and atr14 > 0) else price * 0.025
    is_sell = "SELL" in action

    if is_sell:
        entry_low = round(price * 0.99, 1)
        entry_high = round(price * 1.015, 1)
        stop_loss = round(min(resistances[0] * 1.01, price + 1.8 * atr_val) if resistances else price + 1.8 * atr_val, 1)
        target1 = round(supports[0] if supports else price - 2.0 * atr_val, 1)
        target2 = round(supports[1] if len(supports) > 1 else price - 3.5 * atr_val, 1)
        risk = max(0.1, stop_loss - price)
        reward = max(0.0, price - target1)
    else:
        entry_low = round(max(supports[0], price - 0.6 * atr_val) if supports else price - 0.6 * atr_val, 1)
        entry_high = round(price + 0.35 * atr_val, 1)
        stop_candidate = price - 1.8 * atr_val
        if supports and supports[0] < price * 0.97:
            stop_candidate = max(stop_candidate, supports[0] * 0.985)
        stop_loss = round(max(1.0, stop_candidate), 1)
        t1 = price + 2.2 * atr_val
        if resistances and resistances[0] > price * 1.03:
            t1 = max(t1, resistances[0])
        t2 = max(t1 + 1.6 * atr_val, resistances[1] if len(resistances) > 1 else price + 4.0 * atr_val)
        target1 = round(t1, 1)
        target2 = round(t2, 1)
        risk = max(0.1, price - stop_loss)
        reward = max(0.0, target1 - price)

    rr = round(reward / risk, 2) if risk > 0 else None
    risk_level = "High" if volatility_pct >= 42 else ("Medium" if volatility_pct >= 24 else "Low")
    return {
        "entryLow": entry_low,
        "entryHigh": entry_high,
        "stopLoss": stop_loss,
        "target1": target1,
        "target2": target2,
        "riskReward": rr,
        "riskLevel": risk_level,
    }


def predict_stock(
    symbol: str,
    df_raw: pd.DataFrame,
    *,
    fundamentals: dict[str, Any] | None = None,
    company_news: list[dict[str, Any]] | None = None,
    market_sentiment_score: float = 0.0,
    model: ModelBundle | None = None,
) -> dict[str, Any]:
    """Generate the full Prediction payload matching docs/API.md."""
    df = add_indicators(df_raw)
    last = df.iloc[-1]
    price = float(last["close"])
    bundle = model or load_model()

    rule_score, rule_reasons = _evaluate_technicals(df)
    fund_score, fund_reasons = _evaluate_fundamentals(fundamentals)
    news_score, news_reasons = _evaluate_news(symbol, company_news or [], market_sentiment_score)

    ml_score: float | None = None
    ml_prob_up: float | None = None
    ml_prob_down: float | None = None
    ml_reasons: list[dict[str, Any]] = []

    if bundle.clf is not None and len(df) >= 30:
        feats = make_features(df)
        res = bundle.predict_proba_row(feats.iloc[-1])
        if res is not None:
            ml_prob_up, ml_prob_down = res
            ml_score = round((ml_prob_up - ml_prob_down) * 100.0, 1)
            acc_txt = f" ({bundle.backtest_accuracy*100:.0f}% walk-forward accuracy)" if bundle.backtest_accuracy else ""
            if ml_score >= 12:
                ml_reasons.append(_reason(
                    f"AI model favors upside ({ml_prob_up*100:.0f}% up vs {ml_prob_down*100:.0f}% down)",
                    "AI Model", "bullish", round(ml_score * 0.3, 1),
                    f"Gradient-boosting model trained on NEPSE history{acc_txt} estimates a {ml_prob_up*100:.0f}% chance of a >=3% gain over the next {config.HORIZON_DAYS} trading days.",
                ))
            elif ml_score <= -12:
                ml_reasons.append(_reason(
                    f"AI model warns of downside ({ml_prob_down*100:.0f}% down vs {ml_prob_up*100:.0f}% up)",
                    "AI Model", "bearish", round(ml_score * 0.3, 1),
                    f"Gradient-boosting model trained on NEPSE history{acc_txt} flags a {ml_prob_down*100:.0f}% chance of a >=3% drop over the next {config.HORIZON_DAYS} trading days.",
                ))
            else:
                ml_reasons.append(_reason(
                    "AI model sees range-bound action",
                    "AI Model", "neutral", 0.0,
                    f"Model probabilities are balanced ({ml_prob_up*100:.0f}% up, {ml_prob_down*100:.0f}% down) over the next {config.HORIZON_DAYS} trading days.",
                ))

    # Re-normalize weights if fundamentals or ML are missing
    base_w = dict(bundle.default_weights())
    if ml_score is None:
        base_w["ml"] = 0.0
    if not fundamentals:
        base_w["fundamentals"] = 0.0
    total_w = sum(base_w.values()) or 1.0
    w = {k: round(v / total_w, 3) for k, v in base_w.items()}

    combined = (
        w["rules"] * rule_score
        + w["ml"] * (ml_score or 0.0)
        + w["fundamentals"] * fund_score
        + w["news"] * news_score
    )
    score = round(_clamp(combined, -100.0, 100.0), 1)
    action = _action_from_score(score)

    # Confidence reflects signal strength + agreement across pillars + history depth
    pillars = [rule_score, news_score]
    if ml_score is not None:
        pillars.append(ml_score)
    if fundamentals:
        pillars.append(fund_score)
    signs = [1 if p > 8 else (-1 if p < -8 else 0) for p in pillars]
    non_zero = [s for s in signs if s != 0]
    agreement = (abs(sum(non_zero)) / len(non_zero)) if non_zero else 0.4
    depth_factor = min(1.0, len(df) / 180.0)
    confidence = round(_clamp(35.0 + abs(score) * 0.42 + agreement * 22.0 * depth_factor, 25.0, 95.0), 1)

    all_reasons = sorted(
        rule_reasons + ml_reasons + fund_reasons + news_reasons,
        key=lambda r: abs(float(r["impact"])),
        reverse=True,
    )

    supports, resistances = find_levels(df, price)
    log_rets = np.log(df["close"] / df["close"].shift(1)).dropna().tail(250)
    vol_pct = float(log_rets.std(ddof=1) * math.sqrt(240) * 100.0) if len(log_rets) >= 5 else 25.0
    trade_plan = _build_trade_plan(
        price, float(last.get("atr14") or 0.0), action, supports, resistances, vol_pct
    )
    scenarios, paths = _simulate_outcomes(df, price, score)

    # Plain-English narrative paragraph
    top_bull = [r["factor"] for r in all_reasons if r["signal"] == "bullish"][:2]
    top_bear = [r["factor"] for r in all_reasons if r["signal"] == "bearish"][:2]
    if "BUY" in action:
        drivers = " and ".join(top_bull) if top_bull else "broad technical alignment"
        caution = f" Watch out for {top_bear[0].lower()}." if top_bear else ""
        summary = (
            f"NEPSE AI rates {symbol} a {action} (score {score:+.0f}/100, {confidence:.0f}% confidence) "
            f"for the next {config.HORIZON_DAYS} trading days, driven by {drivers.lower()}.{caution} "
            f"Suggested accumulation zone is Rs. {trade_plan['entryLow']:,.1f}–{trade_plan['entryHigh']:,.1f} "
            f"with a protective stop near Rs. {trade_plan['stopLoss']:,.1f} and first target at Rs. {trade_plan['target1']:,.1f}."
        )
    elif "SELL" in action:
        drivers = " and ".join(top_bear) if top_bear else "weakening price structure"
        silver = f" On the upside, {top_bull[0].lower()} offers partial support." if top_bull else ""
        summary = (
            f"NEPSE AI rates {symbol} a {action} (score {score:+.0f}/100, {confidence:.0f}% confidence) "
            f"for the next {config.HORIZON_DAYS} trading days due to {drivers.lower()}.{silver} "
            f"Holders may consider booking profits or tightening stops around Rs. {trade_plan['stopLoss']:,.1f}, "
            f"with downside support near Rs. {trade_plan['target1']:,.1f}."
        )
    else:
        pos_txt = top_bull[0].lower() if top_bull else "stabilizing support"
        neg_txt = top_bear[0].lower() if top_bear else "overhead resistance"
        summary = (
            f"NEPSE AI rates {symbol} a HOLD (score {score:+.0f}/100, {confidence:.0f}% confidence). "
            f"Signals are mixed: {pos_txt} is offset by {neg_txt}. "
            f"Wait for a cleaner breakout above Rs. {resistances[0]:,.1f} or a pullback toward support before committing fresh capital."
            if resistances else
            f"NEPSE AI rates {symbol} a HOLD (score {score:+.0f}/100, {confidence:.0f}% confidence). "
            f"Signals are mixed ({pos_txt} vs {neg_txt}); patience is favored until direction clarifies."
        )

    return {
        "symbol": symbol,
        "asOf": iso(now_npt()),
        "price": round(price, 2),
        "action": action,
        "score": score,
        "confidence": confidence,
        "horizonDays": config.HORIZON_DAYS,
        "summary": summary,
        "reasons": all_reasons,
        "model": {
            "ruleScore": round(rule_score, 1),
            "mlScore": ml_score,
            "fundamentalScore": round(fund_score, 1),
            "newsScore": round(news_score, 1),
            "mlProbUp": round(ml_prob_up * 100, 1) if ml_prob_up is not None else None,
            "mlProbDown": round(ml_prob_down * 100, 1) if ml_prob_down is not None else None,
            "weights": w,
            "backtestAccuracy": round(bundle.backtest_accuracy * 100, 1) if bundle.backtest_accuracy is not None else None,
            "trainedAt": bundle.trained_at,
            "samples": bundle.samples,
        },
        "tradePlan": trade_plan,
        "levels": {"supports": supports, "resistances": resistances},
        "scenarios": scenarios,
        "scenarioPaths": paths,
        "disclaimer": config.DISCLAIMER,
    }
