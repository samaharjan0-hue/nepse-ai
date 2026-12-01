"""Technical indicators (pure pandas/numpy) and ML feature engineering."""
from __future__ import annotations

import numpy as np
import pandas as pd


def to_frame(candles: list[dict]) -> pd.DataFrame:
    if not candles:
        return pd.DataFrame(columns=["open", "high", "low", "close", "volume"])
    df = pd.DataFrame(candles)
    df["time"] = pd.to_datetime(df["time"])
    df = df.set_index("time").sort_index()
    df = df[~df.index.duplicated(keep="last")]
    return df[["open", "high", "low", "close", "volume"]].astype(float)


def sma(s: pd.Series, n: int) -> pd.Series:
    return s.rolling(n, min_periods=n).mean()


def ema(s: pd.Series, n: int) -> pd.Series:
    return s.ewm(span=n, adjust=False, min_periods=n).mean()


def rsi(s: pd.Series, n: int = 14) -> pd.Series:
    d = s.diff()
    gain = d.clip(lower=0).ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    loss = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    rs = gain / loss.replace(0, np.nan)
    out = 100 - 100 / (1 + rs)
    return out.where(loss != 0, 100.0).where(gain.notna())


def atr(df: pd.DataFrame, n: int = 14) -> pd.Series:
    pc = df["close"].shift()
    tr = pd.concat([df["high"] - df["low"], (df["high"] - pc).abs(), (df["low"] - pc).abs()], axis=1).max(axis=1)
    return tr.ewm(alpha=1 / n, adjust=False, min_periods=n).mean()


def add_indicators(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    c = df["close"]
    df["sma20"], df["sma50"], df["sma200"] = sma(c, 20), sma(c, 50), sma(c, 200)
    df["ema12"], df["ema26"] = ema(c, 12), ema(c, 26)
    df["macd"] = df["ema12"] - df["ema26"]
    df["macdSignal"] = df["macd"].ewm(span=9, adjust=False, min_periods=9).mean()
    df["macdHist"] = df["macd"] - df["macdSignal"]
    df["rsi14"] = rsi(c, 14)
    std20 = c.rolling(20, min_periods=20).std()
    df["bbMiddle"] = df["sma20"]
    df["bbUpper"] = df["sma20"] + 2 * std20
    df["bbLower"] = df["sma20"] - 2 * std20
    df["atr14"] = atr(df, 14)
    low14, high14 = df["low"].rolling(14).min(), df["high"].rolling(14).max()
    df["stochK"] = 100 * (c - low14) / (high14 - low14).replace(0, np.nan)
    df["obv"] = (np.sign(c.diff()).fillna(0) * df["volume"]).cumsum()
    df["volAvg20"] = df["volume"].rolling(20, min_periods=5).mean()
    df["high52"] = df["high"].rolling(250, min_periods=20).max()
    df["low52"] = df["low"].rolling(250, min_periods=20).min()
    return df


FEATURES = [
    "ret1", "ret5", "ret20", "ret60", "dSma20", "dSma50", "dSma200", "sma20Slope", "sma50Slope",
    "rsi", "macdHistN", "bbPctB", "bbWidth", "atrPct", "volRatio", "pos52", "dHigh52", "stochK", "obvSlope",
]


def make_features(df: pd.DataFrame) -> pd.DataFrame:
    """Scale-free features so one model can be trained across all stocks."""
    if "sma20" not in df:
        df = add_indicators(df)
    c = df["close"]
    f = pd.DataFrame(index=df.index)
    f["ret1"] = c.pct_change(1)
    f["ret5"] = c.pct_change(5)
    f["ret20"] = c.pct_change(20)
    f["ret60"] = c.pct_change(60)
    f["dSma20"] = c / df["sma20"] - 1
    f["dSma50"] = c / df["sma50"] - 1
    f["dSma200"] = c / df["sma200"] - 1
    f["sma20Slope"] = df["sma20"].pct_change(5)
    f["sma50Slope"] = df["sma50"].pct_change(10)
    f["rsi"] = df["rsi14"] / 100
    f["macdHistN"] = df["macdHist"] / c
    bw = (df["bbUpper"] - df["bbLower"]).replace(0, np.nan)
    f["bbPctB"] = (c - df["bbLower"]) / bw
    f["bbWidth"] = bw / df["bbMiddle"]
    f["atrPct"] = df["atr14"] / c
    f["volRatio"] = np.log1p(df["volume"]) - np.log1p(df["volAvg20"])
    rng = (df["high52"] - df["low52"]).replace(0, np.nan)
    f["pos52"] = (c - df["low52"]) / rng
    f["dHigh52"] = c / df["high52"] - 1
    f["stochK"] = df["stochK"] / 100
    obv_std = df["obv"].rolling(20).std().replace(0, np.nan)
    f["obvSlope"] = (df["obv"] - df["obv"].shift(20)) / obv_std
    return f.replace([np.inf, -np.inf], np.nan)


def series_or_none(s: pd.Series, digits: int = 2) -> list[float | None]:
    return [None if pd.isna(x) else round(float(x), digits) for x in s]


def find_levels(df: pd.DataFrame, price: float, lookback: int = 160, window: int = 4) -> tuple[list[float], list[float]]:
    """Support/resistance from swing highs/lows clustered within 1.5 %."""
    d = df.tail(lookback)
    if len(d) < window * 2 + 3:
        return [], []
    highs, lows = d["high"].values, d["low"].values
    pivots: list[float] = []
    for i in range(window, len(d) - window):
        if highs[i] == highs[i - window:i + window + 1].max():
            pivots.append(float(highs[i]))
        if lows[i] == lows[i - window:i + window + 1].min():
            pivots.append(float(lows[i]))
    pivots.append(float(d["high"].max()))
    pivots.append(float(d["low"].min()))
    pivots.sort()
    clusters: list[list[float]] = []
    for p in pivots:
        if clusters and abs(p / np.mean(clusters[-1]) - 1) < 0.015:
            clusters[-1].append(p)
        else:
            clusters.append([p])
    levels = [round(float(np.mean(c)), 1) for c in clusters]
    supports = sorted([l for l in levels if l < price * 0.995], reverse=True)[:3]
    resistances = sorted([l for l in levels if l > price * 1.005])[:3]
    return supports, resistances
