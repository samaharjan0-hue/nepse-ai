"""News aggregation, symbol tagging, and financial sentiment analysis for NEPSE."""
from __future__ import annotations

import logging
import re
from typing import Any

from . import sources

log = logging.getLogger("news")

# Domain-tuned financial lexicon for NEPSE / Nepal market headlines & summaries
POSITIVE_WORDS = {
    "gain", "gains", "gained", "rise", "rises", "rose", "rising", "surge", "surges", "surged",
    "rally", "rallies", "jump", "jumps", "jumped", "soar", "soars", "climb", "climbs", "boost",
    "boosts", "profit", "profits", "profitable", "dividend", "bonus", "right share", "rights",
    "growth", "grows", "growing", "record", "high", "bullish", "strong", "positive", "approval",
    "approved", "approves", "expand", "expands", "expansion", "upgrade", "upgraded", "beats",
    "beat", "outperform", "recovery", "recovers", "rebound", "rebounds", "milestone", "increase",
    "increases", "increased", "unlock", "unlocking", "reform", "reforms", "surplus", "completed",
    "launch", "launches", "partnership", "award", "awards", "breakout", "upbeat", "optimism",
}

NEGATIVE_WORDS = {
    "loss", "losses", "fall", "falls", "fell", "falling", "drop", "drops", "dropped", "decline",
    "declines", "declined", "plunge", "plunges", "slump", "slumps", "crash", "crashes", "bearish",
    "weak", "weakness", "negative", "deficit", "debt", "default", "fraud", "scam", "penalty",
    "fine", "fined", "suspend", "suspended", "suspension", "ban", "banned", "risk", "risks",
    "warning", "warns", "downgrade", "downgraded", "miss", "misses", "missed", "shrink", "shrinks",
    "cut", "cuts", "slash", "slashed", "lawsuit", "dispute", "crisis", "inflation", "tightening",
    "slowdown", "contraction", "selloff", "sell-off", "tumble", "tumbles", "dip", "dips", "halt",
    "halted", "investigation", "probe", "liquidation", "bankruptcy", "npl", "bad loan", "pressure",
}

# Common English words that happen to be NEPSE symbols — avoid false-positive symbol matching
STOP_SYMBOLS = {
    "ALL", "AND", "ARE", "FOR", "THE", "NOT", "NEW", "TOP", "LOW", "RUN", "SET", "NET",
    "OIL", "GAS", "PRO", "MAX", "MIN", "ONE", "TWO", "DAY", "END", "BUY", "OUT", "TAX",
    "LTD", "PLC", "IPO", "FPO", "AGM", "SGM", "EPS", "PBV", "LTP", "NPR", "USD", "NRB",
}


def score_text(text: str) -> tuple[str, float]:
    """Return (sentiment_label, score in -1..1)."""
    t = (text or "").lower()
    if not t:
        return "neutral", 0.0
    words = re.findall(r"[a-z][a-z\-]+", t)
    pos = sum(1 for w in words if w in POSITIVE_WORDS)
    neg = sum(1 for w in words if w in NEGATIVE_WORDS)
    # Multi-word phrases
    for phrase in ("right share", "net profit", "bonus share", "cash dividend", "all-time high"):
        if phrase in t:
            pos += 2
    for phrase in ("net loss", "bad loan", "trading halt", "price drop", "circuit breaker"):
        if phrase in t:
            neg += 2
    total = pos + neg
    if total == 0:
        return "neutral", 0.0
    score = (pos - neg) / (total + 1.5)
    if score >= 0.15:
        return "positive", round(score, 3)
    if score <= -0.15:
        return "negative", round(score, 3)
    return "neutral", round(score, 3)


def extract_symbols(text: str, known_symbols: set[str], name_map: dict[str, str], forced: str | None = None) -> list[str]:
    found: set[str] = set()
    if forced:
        found.add(forced.upper())
    # Exact uppercase ticker tokens (2-10 chars)
    for tok in re.findall(r"\b[A-Z]{2,10}\b", text or ""):
        if tok in known_symbols and tok not in STOP_SYMBOLS:
            found.add(tok)
    # Also check distinctive company name prefixes (length >= 6)
    low = (text or "").lower()
    for sym, cname in name_map.items():
        if sym in found or not cname:
            continue
        # First two words of company name if distinctive
        clean = re.sub(r"\b(limited|ltd|co\.|company|nepal|pvt|bittiya|sanstha)\b", "", cname.lower()).strip()
        clean = re.sub(r"\s+", " ", clean)
        if len(clean) >= 8 and clean in low:
            found.add(sym)
    return sorted(found)


async def fetch_all_news(known_symbols: set[str], name_map: dict[str, str]) -> list[dict[str, Any]]:
    """Fetch news from Merolagani and ShareSansar, deduplicate, tag symbols & sentiment."""
    items: list[dict[str, Any]] = []
    try:
        ml_items = await sources.ml_news(symbol="", page=1, size=60)
        items.extend(ml_items)
    except Exception as e:
        log.warning("Merolagani news fetch failed: %s", e)

    try:
        ss_items = await sources.ss_latest_news()
        items.extend(ss_items)
    except Exception as e:
        log.warning("ShareSansar news fetch failed: %s", e)

    seen_ids: set[str] = set()
    seen_titles: set[str] = set()
    cleaned: list[dict[str, Any]] = []

    for it in items:
        nid = it.get("id") or ""
        title = (it.get("title") or "").strip()
        norm_title = re.sub(r"\W+", "", title.lower())
        if not title or nid in seen_ids or norm_title in seen_titles:
            continue
        seen_ids.add(nid)
        seen_titles.add(norm_title)

        full_text = f"{title}. {it.get('summary') or ''}"
        sentiment, sent_score = score_text(full_text)
        syms = extract_symbols(full_text, known_symbols, name_map, forced=it.get("_symbol"))

        cleaned.append({
            "id": nid,
            "title": title,
            "summary": it.get("summary") or "",
            "url": it.get("url") or "",
            "image": it.get("image"),
            "source": it.get("source") or "Merolagani",
            "publishedAt": it.get("publishedAt") or "",
            "symbols": syms,
            "sentiment": sentiment,
            "_sentimentScore": sent_score,
        })

    cleaned.sort(key=lambda x: x.get("publishedAt") or "", reverse=True)
    return cleaned


async def fetch_company_news(symbol: str, known_symbols: set[str], name_map: dict[str, str]) -> list[dict[str, Any]]:
    sym = symbol.upper()
    try:
        raw = await sources.ml_news(symbol=sym, page=1, size=20)
    except Exception as e:
        log.warning("Company news fetch failed for %s: %s", sym, e)
        return []
    out: list[dict[str, Any]] = []
    for it in raw:
        title = (it.get("title") or "").strip()
        if not title:
            continue
        full_text = f"{title}. {it.get('summary') or ''}"
        sentiment, sent_score = score_text(full_text)
        syms = extract_symbols(full_text, known_symbols, name_map, forced=sym)
        out.append({
            "id": it["id"],
            "title": title,
            "summary": it.get("summary") or "",
            "url": it.get("url") or "",
            "image": it.get("image"),
            "source": it.get("source") or "Merolagani",
            "publishedAt": it.get("publishedAt") or "",
            "symbols": syms,
            "sentiment": sentiment,
            "_sentimentScore": sent_score,
        })
    return out


def public_news_item(item: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in item.items() if not k.startswith("_")}
