"""FastAPI server for NEPSE AI — serves REST API + built PWA website + scheduled AI jobs."""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Any

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from fastapi import FastAPI, HTTPException, Query, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config, news as news_mod, sources
from .store import store
from .timeutil import NPT, is_market_open

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
log = logging.getLogger("nepse-ai")

scheduler = AsyncIOScheduler(timezone=NPT)


async def _bootstrap_data() -> None:
    """Initial background warmup so server starts listening immediately (important for cloud healthchecks)."""
    try:
        if not store.quotes or not store.market_summary:
            await store.refresh_market()
        if not store.news_items:
            await store.refresh_news()
        if len(store.signals) < 10:
            # Kick off an initial quick batch of top 30 liquid stocks so AI Top Picks populate right away
            await store.run_daily_training_and_scan(max_stocks=30)
    except Exception as e:
        log.warning("Bootstrap warmup error: %s", e)


async def _market_tick() -> None:
    if is_market_open():
        await store.refresh_market()
    else:
        # Refresh every 30 min when market is closed
        if not store.last_market_update:
            await store.refresh_market()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    warmup_task = asyncio.create_task(_bootstrap_data())
    if config.ENABLE_SCHEDULER:
        scheduler.add_job(_market_tick, "interval", seconds=config.MARKET_REFRESH_OPEN_SEC, id="market_live", max_instances=1)
        scheduler.add_job(store.refresh_market, "interval", seconds=config.MARKET_REFRESH_CLOSED_SEC, id="market_periodic", max_instances=1)
        scheduler.add_job(store.refresh_news, "interval", seconds=config.NEWS_REFRESH_SEC, id="news_refresh", max_instances=1)
        # Daily after NEPSE closes (15:25 NPT, Sun–Thu) + weekend refresh: retrain ML model & rescan signals
        scheduler.add_job(
            store.run_daily_training_and_scan,
            CronTrigger(day_of_week="sun,mon,tue,wed,thu", hour=15, minute=25, timezone=NPT),
            id="daily_ai_retrain",
            max_instances=1,
        )
        scheduler.start()
        log.info("Scheduler started (NPT timezone)")
    yield
    warmup_task.cancel()
    if scheduler.running:
        scheduler.shutdown(wait=False)
    await sources.close()


app = FastAPI(title="NEPSE AI API", version=config.VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ------------------------------------------------------------------ REST API routes

@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "version": config.VERSION,
        "marketOpen": is_market_open(),
        "stocksTracked": len(store.quotes),
        "lastMarketUpdate": store.last_market_update,
        "lastNewsUpdate": store.last_news_update,
        "lastSignalsUpdate": store.last_signals_update,
    }


@app.get("/api/market/summary")
async def market_summary() -> dict[str, Any]:
    if not store.market_summary:
        await store.refresh_market()
    if not store.market_summary:
        raise HTTPException(status_code=503, detail="Market data temporarily unavailable")
    # Update live marketOpen flag
    out = dict(store.market_summary)
    out["marketOpen"] = is_market_open()
    return out


@app.get("/api/index/history")
async def index_history(days: int = Query(365, ge=7, le=1095)) -> dict[str, Any]:
    if not store.nepse_candles:
        store.nepse_candles = await store.get_candles("NEPSE")
    from .store import _slice_days
    return {"symbol": "NEPSE", "candles": _slice_days(store.nepse_candles, days)}


@app.get("/api/stocks")
async def list_stocks() -> list[dict[str, Any]]:
    if not store.quotes:
        await store.refresh_market()
    return store.list_stocks()


@app.get("/api/search")
async def search_stocks(q: str = Query("", max_length=80)) -> list[dict[str, Any]]:
    if not store.companies and not store.quotes:
        await store.refresh_market()
    return store.search(q, limit=20)


@app.get("/api/stocks/{symbol}")
async def stock_detail(symbol: str) -> dict[str, Any]:
    try:
        return await store.get_stock_detail(symbol)
    except KeyError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e


@app.get("/api/stocks/{symbol}/history")
async def stock_history(symbol: str, days: int = Query(365, ge=7, le=1095)) -> dict[str, Any]:
    try:
        return await store.get_stock_history_with_indicators(symbol, days=days)
    except KeyError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e


@app.get("/api/stocks/{symbol}/prediction")
async def stock_prediction(symbol: str) -> dict[str, Any]:
    try:
        return await store.get_prediction(symbol)
    except KeyError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e


@app.get("/api/signals")
async def signals(
    action: str | None = Query(None),
    limit: int = Query(50, ge=1, le=300),
) -> dict[str, Any]:
    return store.list_signals(action=action, limit=limit)


@app.get("/api/news")
async def list_news(
    symbol: str | None = Query(None, max_length=20),
    q: str | None = Query(None, max_length=100),
    limit: int = Query(50, ge=1, le=150),
) -> list[dict[str, Any]]:
    if not store.news_items:
        await store.refresh_news()

    items = list(store.news_items)
    if symbol:
        items = await store.get_company_news(symbol)

    if q:
        ql = q.strip().lower()
        items = [
            n for n in items
            if ql in (n.get("title") or "").lower()
            or ql in (n.get("summary") or "").lower()
            or any(ql == s.lower() for s in (n.get("symbols") or []))
        ]

    items.sort(key=lambda x: x.get("publishedAt") or "", reverse=True)
    return [news_mod.public_news_item(n) for n in items[:limit]]


class FeedbackIn(BaseModel):
    message: str = Field(..., min_length=3, max_length=2000)
    contact: str | None = Field(None, max_length=200)


@app.post("/api/feedback")
async def submit_feedback(body: FeedbackIn) -> dict[str, bool]:
    store.save_feedback(body.message, body.contact)
    return {"ok": True}


@app.get("/api/feedback")
async def get_feedback(x_admin_token: str | None = Header(None)) -> list[dict[str, Any]]:
    if config.ADMIN_TOKEN and x_admin_token != config.ADMIN_TOKEN:
        raise HTTPException(status_code=403, detail="Invalid admin token")
    return store.list_feedback()


@app.get("/api/agent/status")
async def agent_status() -> dict[str, Any]:
    return store.agent_status()


@app.post("/api/admin/retrain")
async def trigger_retrain(
    max_stocks: int = Query(50, ge=5, le=250),
    x_admin_token: str | None = Header(None),
) -> dict[str, Any]:
    if config.ADMIN_TOKEN and x_admin_token != config.ADMIN_TOKEN:
        raise HTTPException(status_code=403, detail="Invalid admin token")
    return await store.run_daily_training_and_scan(max_stocks=max_stocks)


# ------------------------------------------------------------------ Static PWA Frontend

@app.get("/{full_path:path}")
async def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    dist = config.WEB_DIST
    if not dist.exists():
        raise HTTPException(status_code=404, detail="Frontend not built yet. Run npm run build in web/.")
    if full_path:
        candidate = (dist / full_path).resolve()
        if candidate.is_file() and str(candidate).startswith(str(dist.resolve())):
            no_cache = candidate.name in ("index.html", "sw.js", "registerSW.js", "manifest.webmanifest")
            headers = {"Cache-Control": "no-cache, no-store, must-revalidate"} if no_cache else {}
            return FileResponse(str(candidate), headers=headers)
    index = dist / "index.html"
    if index.exists():
        return FileResponse(str(index), headers={"Cache-Control": "no-cache, no-store, must-revalidate"})
    raise HTTPException(status_code=404, detail="Frontend index.html not found")
