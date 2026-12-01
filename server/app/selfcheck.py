"""CLI self-check & daily AI retrain runner.

Usage:
  python -m app.selfcheck              # verifies all scrapers, indicators, and predictor
  python -m app.selfcheck --retrain    # refreshes market + news, retrains ML model & scans signals
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys

from . import sources
from .store import store


async def run_check(retrain: bool, max_stocks: int) -> int:
    report: dict = {"ok": True, "checks": {}}
    try:
        await store.refresh_market()
        report["checks"]["market"] = {
            "ok": bool(store.market_summary and len(store.quotes) > 50),
            "stocksTracked": len(store.quotes),
            "nepseIndex": (store.market_summary or {}).get("index", {}).get("value"),
        }

        await store.refresh_news()
        report["checks"]["news"] = {
            "ok": len(store.news_items) >= 5,
            "count": len(store.news_items),
        }

        if retrain:
            res = await store.run_daily_training_and_scan(max_stocks=max_stocks)
            report["checks"]["retrain"] = res

        pred = await store.get_prediction("NABIL")
        report["checks"]["prediction_NABIL"] = {
            "ok": pred["action"] in ("STRONG BUY", "BUY", "HOLD", "SELL", "STRONG SELL") and len(pred["reasons"]) >= 2,
            "action": pred["action"],
            "score": pred["score"],
            "confidence": pred["confidence"],
            "reasonsCount": len(pred["reasons"]),
            "scenariosCount": len(pred["scenarios"]),
        }

        report["ok"] = all(c.get("ok", True) for c in report["checks"].values())
    except Exception as e:
        report["ok"] = False
        report["error"] = str(e)
    finally:
        await sources.close()

    print(json.dumps(report, indent=2))
    return 0 if report["ok"] else 1


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--retrain", action="store_true", help="Run ML retraining & signal scan")
    p.add_argument("--max-stocks", type=int, default=60, help="Stocks to scan during retrain")
    args = p.parse_args()
    sys.exit(asyncio.run(run_check(args.retrain, args.max_stocks)))


if __name__ == "__main__":
    main()
