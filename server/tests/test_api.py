"""Unit tests for indicators, news sentiment, ML trainer, and predictor."""
from __future__ import annotations

import math
from datetime import date, timedelta

import numpy as np
import pandas as pd

from app import indicators, ml_model, news, predictor


def _synthetic_candles(n: int = 280, drift: float = 0.001, seed: int = 7) -> list[dict]:
    rng = np.random.default_rng(seed)
    start = date(2025, 1, 1)
    price = 500.0
    out = []
    for i in range(n):
        d = start + timedelta(days=i)
        ret = drift + rng.normal(0, 0.015)
        o = price
        c = max(50.0, price * math.exp(ret))
        h = max(o, c) * (1 + abs(rng.normal(0, 0.006)))
        l = min(o, c) * (1 - abs(rng.normal(0, 0.006)))
        v = int(rng.integers(5_000, 120_000))
        out.append({"time": d.isoformat(), "open": round(o, 2), "high": round(h, 2), "low": round(l, 2), "close": round(c, 2), "volume": v})
        price = c
    return out


def test_indicators_and_features():
    df = indicators.to_frame(_synthetic_candles(260))
    enriched = indicators.add_indicators(df)
    for col in ("sma20", "sma50", "sma200", "rsi14", "macd", "bbUpper", "bbLower", "atr14"):
        assert col in enriched.columns
        assert pd.notna(enriched[col].iloc[-1])
    feats = indicators.make_features(enriched)
    assert list(feats.columns) == indicators.FEATURES
    assert pd.notna(feats["rsi"].iloc[-1])


def test_news_sentiment_and_symbols():
    label, score = news.score_text("NABIL reports record net profit and declares 15% bonus share dividend")
    assert label == "positive" and score > 0
    label2, score2 = news.score_text("Company faces net loss and trading halt amid fraud investigation")
    assert label2 == "negative" and score2 < 0
    syms = news.extract_symbols("NABIL and ADBL rally after strong quarterly earnings", {"NABIL", "ADBL", "NICA"}, {})
    assert syms == ["ADBL", "NABIL"]


def test_predictor_contract_and_scenarios():
    df = indicators.to_frame(_synthetic_candles(280, drift=0.0018, seed=42))
    pred = predictor.predict_stock(
        "NABIL",
        df,
        fundamentals={"pe": 15.2, "eps": 34.0, "pbv": 2.1, "dividendPct": 14.0},
        company_news=[{"title": "NABIL profit surges", "sentiment": "positive", "_sentimentScore": 0.6}],
        market_sentiment_score=25.0,
    )
    assert pred["symbol"] == "NABIL"
    assert pred["action"] in ("STRONG BUY", "BUY", "HOLD", "SELL", "STRONG SELL")
    assert -100 <= pred["score"] <= 100
    assert 0 <= pred["confidence"] <= 100
    assert len(pred["reasons"]) >= 3
    assert len(pred["scenarios"]) == 3
    assert len(pred["scenarioPaths"]) == 61
    # Quantile ordering p10 <= p25 <= p50 <= p75 <= p90
    for sc in pred["scenarios"]:
        assert sc["bear"] <= sc["p25"] <= sc["base"] <= sc["p75"] <= sc["bull"]
        assert 0 <= sc["probUp"] <= 100


def test_ml_training_and_inference(tmp_path, monkeypatch):
    monkeypatch.setattr(ml_model, "MODEL_FILE", tmp_path / "m.pkl")
    monkeypatch.setattr(ml_model, "META_FILE", tmp_path / "meta.json")
    monkeypatch.setattr(ml_model, "_bundle", None)
    histories = {
        f"SYM{i}": indicators.to_frame(_synthetic_candles(220, drift=0.0005 * (1 if i % 2 == 0 else -1), seed=10 + i))
        for i in range(6)
    }
    bundle = ml_model.train_from_histories(histories)
    assert bundle.clf is not None
    assert bundle.backtest_accuracy is not None
    feats = indicators.make_features(histories["SYM0"])
    probs = bundle.predict_proba_row(feats.iloc[-1])
    assert probs is not None
    assert 0.0 <= probs[0] <= 1.0 and 0.0 <= probs[1] <= 1.0


def test_merolagani_live_table_ohlc_column_order():
    from app import sources

    sample_html = """
    <table data-live="live-trading"><tbody>
      <tr>
        <td><a href="/CompanyDetail.aspx?symbol=GHL" title="GHL (Ghalemdi Hydro Limited)">GHL</a></td>
        <td>315.30</td><td>0.57</td><td>317.00</td><td>311.60</td><td>313.50</td><td>313,093</td><td></td><td></td>
      </tr>
    </tbody></table>
    """
    rows = sources.parse_ml_live_market(sample_html)
    assert len(rows) == 1
    assert rows[0]["symbol"] == "GHL"
    assert rows[0]["open"] == 313.50
    assert rows[0]["high"] == 317.00
    assert rows[0]["low"] == 311.60
    assert rows[0]["high"] >= rows[0]["ltp"] >= rows[0]["low"]
