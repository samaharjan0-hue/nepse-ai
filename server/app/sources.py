"""Scrapers / clients for public NEPSE data sources.

Primary: merolagani.com (live market JSON, OHLCV history, news JSON, company page)
Secondary: sharesansar.com (end-of-day full price table, latest news)

All functions are async and polite (shared client, concurrency limit, small delay).
If a source changes its HTML these parsers are the place to fix – the
self-improvement agent checks them via `python -m app.selfcheck`.
"""
from __future__ import annotations

import asyncio
import html
import logging
import re
import time
from datetime import datetime
from typing import Any

import httpx
from bs4 import BeautifulSoup

from . import config
from .timeutil import NPT, ts_to_npt_date

log = logging.getLogger("sources")

ML = "https://merolagani.com"
SS = "https://www.sharesansar.com"

_client: httpx.AsyncClient | None = None
_sem = asyncio.Semaphore(config.MAX_CONCURRENCY)


def client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(
            timeout=httpx.Timeout(config.HTTP_TIMEOUT_SEC, connect=8.0),
            follow_redirects=True,
            headers={"User-Agent": config.USER_AGENT, "Accept-Language": "en-US,en;q=0.9"},
        )
    return _client


async def close() -> None:
    if _client is not None:
        await _client.aclose()


async def _get(url: str, *, params: dict | None = None, headers: dict | None = None, retries: int = 2) -> httpx.Response:
    last: Exception | None = None
    for attempt in range(retries + 1):
        async with _sem:
            try:
                r = await client().get(url, params=params, headers=headers)
                await asyncio.sleep(config.REQUEST_DELAY_SEC)
                r.raise_for_status()
                return r
            except Exception as e:  # noqa: BLE001
                last = e
        await asyncio.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"GET {url} failed: {last}")


def num(s: Any) -> float | None:
    """Parse '1,234.50' / '12.3%' / '-' into float."""
    if s is None:
        return None
    if isinstance(s, (int, float)):
        return float(s)
    t = str(s).replace(",", "").replace("%", "").strip()
    m = re.search(r"-?\d+(?:\.\d+)?", t)
    return float(m.group()) if m else None


def strip_html(s: str | None) -> str:
    if not s:
        return ""
    text = BeautifulSoup(s, "html.parser").get_text(" ", strip=True)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


# --------------------------------------------------------------------------- merolagani

async def ml_market_summary() -> dict:
    r = await _get(
        f"{ML}/handlers/webrequesthandler.ashx",
        params={"type": "market_summary"},
        headers={"X-Requested-With": "XMLHttpRequest", "Referer": f"{ML}/LatestMarket.aspx"},
    )
    data = r.json()
    if data.get("mt") != "ok":
        raise RuntimeError("market_summary not ok")
    return data


async def ml_companies() -> list[dict]:
    """All listed securities: [{symbol, name}]"""
    r = await _get(f"{ML}/handlers/AutoSuggestHandler.ashx", params={"type": "Company"},
                   headers={"X-Requested-With": "XMLHttpRequest"})
    out = []
    for row in r.json():
        sym = (row.get("d") or "").strip().upper()
        label = row.get("l") or ""
        m = re.match(r"^\s*\S+\s*\((.*)\)\s*$", label)
        name = m.group(1).strip() if m else label
        if sym:
            out.append({"symbol": sym, "name": html.unescape(name)})
    return out


def parse_ml_live_market(html_text: str) -> list[dict]:
    """Parse Merolagani LatestMarket.aspx HTML into quote rows."""
    soup = BeautifulSoup(html_text, "html.parser")
    table = soup.find("table", attrs={"data-live": "live-trading"})
    rows: list[dict] = []
    if not table:
        return rows
    for tr in table.select("tbody tr"):
        tds = tr.find_all("td")
        if len(tds) < 7:
            continue
        a = tds[0].find("a")
        sym = (a.get_text(strip=True) if a else tds[0].get_text(strip=True)).upper()
        title = a.get("title", "") if a else ""
        m = re.match(r"^\s*\S+\s*\((.*)\)\s*$", title)
        # Note: Merolagani's LatestMarket.aspx <tbody> columns are:
        # [0] Symbol, [1] LTP, [2] %Chg, [3] High, [4] Low, [5] Open, [6] Qty
        rows.append({
            "symbol": sym,
            "name": html.unescape(m.group(1)) if m else sym,
            "ltp": num(tds[1].get_text()),
            "changePct": num(tds[2].get_text()),
            "high": num(tds[3].get_text()),
            "low": num(tds[4].get_text()),
            "open": num(tds[5].get_text()),
            "volume": num(tds[6].get_text()),
        })
    return rows


async def ml_live_market() -> list[dict]:
    """Parse the live trading table (symbol, name, LTP, %chg, open, high, low, qty)."""
    r = await _get(f"{ML}/LatestMarket.aspx")
    return parse_ml_live_market(r.text)


async def ml_history(symbol: str, calendar_days: int | None = None) -> list[dict]:
    """Daily OHLCV candles (adjusted) – TradingView UDF format from merolagani."""
    days = calendar_days or config.HISTORY_CALENDAR_DAYS
    end = int(time.time()) + 86400
    start = end - days * 86400
    r = await _get(
        f"{ML}/handlers/TechnicalChartHandler.ashx",
        params={"type": "get_advanced_chart", "symbol": symbol, "resolution": "1D",
                "rangeStartDate": start, "rangeEndDate": end, "from": "", "isAdjust": 1, "currencyCode": "NPR"},
        headers={"X-Requested-With": "XMLHttpRequest"},
    )
    d = r.json()
    if d.get("s") != "ok" or not d.get("t"):
        return []
    by_date: dict[str, dict] = {}
    for t, o, h, l, c, v in zip(d["t"], d["o"], d["h"], d["l"], d["c"], d.get("v") or [0] * len(d["t"])):
        if c is None:
            continue
        date = ts_to_npt_date(t)
        by_date[date] = {"time": date, "open": float(o or c), "high": float(h or c), "low": float(l or c),
                         "close": float(c), "volume": float(v or 0)}
    return [by_date[k] for k in sorted(by_date)]


_FUND_KEYS = {
    "sector": "sector",
    "shares outstanding": "sharesOutstanding",
    "market price": "marketPrice",
    "52 weeks high - low": "range52",
    "180 day average": "avg180",
    "120 day average": "avg120",
    "1 year yield": "oneYearYield",
    "eps": "eps",
    "p/e ratio": "pe",
    "book value": "bookValue",
    "pbv": "pbv",
    "% dividend": "dividend",
    "% bonus": "bonus",
    "market capitalization": "marketCap",
}


async def ml_company_detail(symbol: str) -> dict:
    r = await _get(f"{ML}/CompanyDetail.aspx", params={"symbol": symbol})
    soup = BeautifulSoup(r.text, "html.parser")
    raw: dict[str, str] = {}
    for tr in soup.select("table tr"):
        th, td = tr.find("th"), tr.find("td")
        if not th or not td:
            continue
        key = re.sub(r"\s+", " ", th.get_text(" ", strip=True)).strip().lower()
        if key in _FUND_KEYS and _FUND_KEYS[key] not in raw:
            raw[_FUND_KEYS[key]] = re.sub(r"\s+", " ", td.get_text(" ", strip=True))
    name_el = soup.find(id=re.compile("CompanyDetail1_companyName$"))
    out: dict[str, Any] = {"symbol": symbol}
    if name_el:
        out["name"] = re.sub(r"\s*\([^)]*\)\s*$", "", name_el.get_text(strip=True))
    out["sector"] = raw.get("sector") or None
    out["sharesOutstanding"] = num(raw.get("sharesOutstanding"))
    out["avg120"] = num(raw.get("avg120"))
    out["avg180"] = num(raw.get("avg180"))
    out["oneYearYield"] = num(raw.get("oneYearYield"))
    eps_txt = raw.get("eps") or ""
    out["eps"] = num(eps_txt)
    m = re.search(r"\((.*?)\)", eps_txt)
    out["epsPeriod"] = m.group(1) if m else None
    out["pe"] = num(raw.get("pe"))
    out["bookValue"] = num(raw.get("bookValue"))
    out["pbv"] = num(raw.get("pbv"))
    div_txt = raw.get("dividend") or ""
    out["dividendPct"] = num(div_txt)
    m = re.search(r"\((.*?)\)", div_txt)
    out["dividendPeriod"] = m.group(1) if m else None
    out["bonusPct"] = num(raw.get("bonus"))
    out["marketCap"] = num(raw.get("marketCap"))
    rng = raw.get("range52") or ""
    m = re.findall(r"\d[\d,]*\.?\d*", rng)
    if len(m) >= 2:
        out["high52w"], out["low52w"] = num(m[0]), num(m[1])
    return out


async def ml_news(symbol: str = "", page: int = 1, size: int = 50) -> list[dict]:
    r = await _get(
        f"{ML}/handlers/webrequesthandler.ashx",
        params={"type": "get_news", "newsID": 0, "newsCategoryID": 0, "symbol": symbol, "page": page,
                "pageSize": size, "popular": "false", "includeFeatured": "true",
                "news": "#ctl00_ContentPlaceHolder1_txtNews", "languageType": "EN"},
        headers={"X-Requested-With": "XMLHttpRequest", "Referer": f"{ML}/NewsList.aspx"},
    )
    out = []
    for n in r.json() or []:
        nid = n.get("newsID")
        img = n.get("imagePath")
        published = n.get("newsDateAD") or ""
        try:
            dt = datetime.fromisoformat(published.split(".")[0]).replace(tzinfo=NPT)
        except Exception:
            dt = datetime.now(NPT)
        out.append({
            "id": f"ml-{nid}",
            "title": html.unescape(n.get("newsTitle") or "").strip(),
            "summary": strip_html(n.get("newsOverview"))[:600],
            "url": f"{ML}/NewsDetail.aspx?newsID={nid}",
            "image": f"{ML}/{img.replace(chr(92), '/')}" if img else None,
            "source": "Merolagani",
            "publishedAt": dt.isoformat(timespec="seconds"),
            "_symbol": symbol or None,
        })
    return out


# --------------------------------------------------------------------------- sharesansar

async def ss_today_prices() -> dict[str, dict]:
    """End-of-day table with turnover, prev close, transactions, 52w hi/lo."""
    r = await _get(f"{SS}/today-share-price")
    soup = BeautifulSoup(r.text, "html.parser")
    table = soup.find("table", id="headFixed")
    out: dict[str, dict] = {}
    if not table:
        return out
    headers = [th.get_text(" ", strip=True).lower() for th in table.select("thead th")]

    def col(name: str) -> int | None:
        return headers.index(name) if name in headers else None

    idx = {k: col(k) for k in ["symbol", "open", "high", "low", "close", "ltp", "vol", "prev. close",
                               "turnover", "trans.", "diff", "diff %", "52 weeks high", "52 weeks low"]}
    for tr in table.select("tbody tr"):
        tds = tr.find_all("td")
        if not tds or idx["symbol"] is None or len(tds) < len(headers):
            continue
        a = tds[idx["symbol"]].find("a")
        sym = tds[idx["symbol"]].get_text(strip=True).upper()

        def v(k: str) -> float | None:
            i = idx.get(k)
            return num(tds[i].get_text()) if i is not None else None

        out[sym] = {
            "symbol": sym, "name": html.unescape(a.get("title", "")) if a else sym,
            "open": v("open"), "high": v("high"), "low": v("low"), "close": v("close"), "ltp": v("ltp"),
            "volume": v("vol"), "prevClose": v("prev. close"), "turnover": v("turnover"),
            "transactions": v("trans."), "change": v("diff"), "changePct": v("diff %"),
            "high52w": v("52 weeks high"), "low52w": v("52 weeks low"),
        }
    return out


_SS_DATE = re.compile(r"(\w+day),\s+(\w+ \d{1,2}, \d{4})")


async def ss_latest_news() -> list[dict]:
    r = await _get(f"{SS}/category/latest")
    soup = BeautifulSoup(r.text, "html.parser")
    out = []
    for div in soup.select("div.featured-news-list"):
        a = div.select_one("a[title]") or div.find("a")
        h = div.select_one(".featured-news-title")
        if not a or not h:
            continue
        url = a.get("href", "")
        img = div.find("img")
        date_txt = div.select_one(".text-org")
        dt = datetime.now(NPT)
        if date_txt:
            m = _SS_DATE.search(date_txt.get_text(" ", strip=True))
            if m:
                try:
                    dt = datetime.strptime(m.group(2), "%B %d, %Y").replace(hour=12, tzinfo=NPT)
                except ValueError:
                    pass
        slug = url.rstrip("/").rsplit("/", 1)[-1]
        out.append({
            "id": f"ss-{slug}"[:120],
            "title": html.unescape(h.get_text(" ", strip=True)),
            "summary": "",
            "url": url,
            "image": img.get("src") if img else None,
            "source": "ShareSansar",
            "publishedAt": dt.isoformat(timespec="seconds"),
            "_symbol": None,
        })
    return out
