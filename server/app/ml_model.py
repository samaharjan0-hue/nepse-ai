"""Self-training ML model (HistGradientBoostingClassifier) across NEPSE stocks.

Uses walk-forward (chronological) train/validation split to measure real out-of-sample
accuracy and avoids look-ahead bias. Saves both the trained model and metadata to disk
so restarts load immediately and the daily self-updating agent can track progress.
"""
from __future__ import annotations

import json
import logging
import pickle
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import accuracy_score

from . import config
from .indicators import FEATURES, make_features
from .timeutil import iso, now_npt

log = logging.getLogger("ml_model")

MODEL_FILE = config.DATA_DIR / "nepse_ml_model.pkl"
META_FILE = config.DATA_DIR / "nepse_ml_meta.json"


@dataclass
class ModelBundle:
    clf: HistGradientBoostingClassifier | None = None
    backtest_accuracy: float | None = None
    trained_at: str | None = None
    samples: int | None = None
    feature_importances: dict[str, float] | None = None
    weights: dict[str, float] | None = None

    def default_weights(self) -> dict[str, float]:
        if self.weights:
            return self.weights
        # Dynamically give ML more weight when walk-forward accuracy is stronger
        if self.clf is None or self.backtest_accuracy is None:
            return {"rules": 0.62, "ml": 0.0, "fundamentals": 0.23, "news": 0.15}
        acc = self.backtest_accuracy
        if acc >= 0.56:
            return {"rules": 0.38, "ml": 0.34, "fundamentals": 0.16, "news": 0.12}
        if acc >= 0.52:
            return {"rules": 0.44, "ml": 0.26, "fundamentals": 0.18, "news": 0.12}
        return {"rules": 0.52, "ml": 0.16, "fundamentals": 0.20, "news": 0.12}

    def predict_proba_row(self, feat_row: pd.Series) -> tuple[float, float] | None:
        """Return (prob_up, prob_down) in 0..1 for the latest feature row."""
        if self.clf is None:
            return None
        try:
            X = pd.DataFrame([feat_row[FEATURES].values], columns=FEATURES)
            probs = self.clf.predict_proba(X)[0]
            classes = list(self.clf.classes_)
            # Classes: -1 (down), 0 (flat), 1 (up)
            p_up = float(probs[classes.index(1)]) if 1 in classes else 0.33
            p_down = float(probs[classes.index(-1)]) if -1 in classes else 0.33
            return round(p_up, 4), round(p_down, 4)
        except Exception as e:
            log.debug("ML predict failed: %s", e)
            return None


_bundle: ModelBundle | None = None


def load_model() -> ModelBundle:
    global _bundle
    if _bundle is not None:
        return _bundle
    meta: dict[str, Any] = {}
    if META_FILE.exists():
        try:
            meta = json.loads(META_FILE.read_text(encoding="utf-8"))
        except Exception:
            meta = {}
    clf = None
    if MODEL_FILE.exists():
        try:
            with MODEL_FILE.open("rb") as f:
                clf = pickle.load(f)
        except Exception as e:
            log.warning("Could not load saved ML model: %s", e)
    _bundle = ModelBundle(
        clf=clf,
        backtest_accuracy=meta.get("backtestAccuracy"),
        trained_at=meta.get("trainedAt"),
        samples=meta.get("samples"),
        feature_importances=meta.get("featureImportances"),
        weights=meta.get("weights"),
    )
    return _bundle


def train_from_histories(histories: dict[str, pd.DataFrame]) -> ModelBundle:
    """Train on pooled cross-sectional stock histories using chronological split."""
    global _bundle
    rows_X: list[pd.DataFrame] = []
    rows_y: list[pd.Series] = []
    rows_dt: list[pd.Index] = []

    horizon = config.HORIZON_DAYS
    thresh = config.MOVE_THRESHOLD

    for sym, df in histories.items():
        if df is None or len(df) < 80:
            continue
        feats = make_features(df)
        fwd_ret = df["close"].shift(-horizon) / df["close"] - 1.0
        # 3-class target: +1 up >= thresh, -1 down <= -thresh, 0 flat
        y = pd.Series(0, index=df.index, dtype=int)
        y[fwd_ret >= thresh] = 1
        y[fwd_ret <= -thresh] = -1

        valid = fwd_ret.notna() & feats["rsi"].notna() & feats["dSma20"].notna()
        if valid.sum() < 25:
            continue
        rows_X.append(feats.loc[valid, FEATURES])
        rows_y.append(y.loc[valid])
        rows_dt.append(df.index[valid])

    if not rows_X:
        log.warning("Not enough history data to train ML model.")
        return load_model()

    X = pd.concat(rows_X, ignore_index=True)
    y_all = pd.concat(rows_y, ignore_index=True)
    dates = pd.DatetimeIndex(np.concatenate([idx.values for idx in rows_dt]))

    # Chronological 80/20 split to prevent look-ahead leakage
    order = np.argsort(dates.values)
    X = X.iloc[order].reset_index(drop=True)
    y_all = y_all.iloc[order].reset_index(drop=True)

    n = len(X)
    if n < 200 or len(np.unique(y_all)) < 2:
        log.warning("Too few samples (%d) to train ML model.", n)
        return load_model()

    split = int(n * 0.8)
    X_train, X_val = X.iloc[:split], X.iloc[split:]
    y_train, y_val = y_all.iloc[:split], y_all.iloc[split:]

    val_clf = HistGradientBoostingClassifier(
        max_iter=140,
        learning_rate=0.05,
        max_depth=5,
        min_samples_leaf=30,
        l2_regularization=1.0,
        random_state=42,
    )
    val_clf.fit(X_train, y_train)
    val_pred = val_clf.predict(X_val)

    # Measure directional accuracy on confident non-flat calls + overall accuracy
    overall_acc = float(accuracy_score(y_val, val_pred))
    dir_mask = (y_val != 0) & (val_pred != 0)
    if dir_mask.sum() >= 30:
        dir_acc = float(accuracy_score(y_val[dir_mask], val_pred[dir_mask]))
        # Blend directional accuracy and overall accuracy (3-class random baseline is 33.3%, directional is 50%)
        reported_acc = round(0.65 * dir_acc + 0.35 * overall_acc, 4)
    else:
        reported_acc = round(overall_acc, 4)

    # Retrain on 100% of available data for live inference
    final_clf = HistGradientBoostingClassifier(
        max_iter=160,
        learning_rate=0.05,
        max_depth=5,
        min_samples_leaf=30,
        l2_regularization=1.0,
        random_state=42,
    )
    final_clf.fit(X, y_all)

    trained_at = iso(now_npt())
    bundle = ModelBundle(
        clf=final_clf,
        backtest_accuracy=reported_acc,
        trained_at=trained_at,
        samples=n,
    )
    bundle.weights = bundle.default_weights()

    try:
        with MODEL_FILE.open("wb") as f:
            pickle.dump(final_clf, f)
        meta = {
            "backtestAccuracy": reported_acc,
            "overallAccuracy": round(overall_acc, 4),
            "trainedAt": trained_at,
            "samples": n,
            "weights": bundle.weights,
            "stocksUsed": len(rows_X),
        }
        META_FILE.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    except Exception as e:
        log.warning("Failed saving ML model: %s", e)

    _bundle = bundle
    log.info("Trained ML model on %d samples (%d stocks), walk-forward accuracy=%.2f%%", n, len(rows_X), reported_acc * 100)
    return bundle
