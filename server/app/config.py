"""Central configuration (override everything with environment variables)."""
from __future__ import annotations

import os
from pathlib import Path

VERSION = "1.0.0"

SERVER_DIR = Path(__file__).resolve().parent.parent          # .../nepse-ai/server
ROOT_DIR = SERVER_DIR.parent                                  # .../nepse-ai

DATA_DIR = Path(os.getenv("DATA_DIR", str(SERVER_DIR / "data")))
CACHE_DIR = DATA_DIR / "cache"
WEB_DIST = Path(os.getenv("WEB_DIST", str(ROOT_DIR / "web" / "dist")))
CHANGELOG_FILE = Path(os.getenv("CHANGELOG_FILE", str(ROOT_DIR / "CHANGELOG.md")))

# How much daily history to download per stock (calendar days). ~2 years gives
# SMA200 + a full 52-week window + enough rows for training the ML model.
HISTORY_CALENDAR_DAYS = int(os.getenv("HISTORY_CALENDAR_DAYS", "760"))

# Politeness towards public data sources.
MAX_CONCURRENCY = int(os.getenv("MAX_CONCURRENCY", "4"))
REQUEST_DELAY_SEC = float(os.getenv("REQUEST_DELAY_SEC", "0.25"))
HTTP_TIMEOUT_SEC = float(os.getenv("HTTP_TIMEOUT_SEC", "30"))
USER_AGENT = os.getenv(
    "USER_AGENT",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/130.0 Safari/537.36 NEPSE-AI/1.0",
)

# Background jobs
ENABLE_SCHEDULER = os.getenv("ENABLE_SCHEDULER", "1") == "1"
MARKET_REFRESH_OPEN_SEC = int(os.getenv("MARKET_REFRESH_OPEN_SEC", "60"))
MARKET_REFRESH_CLOSED_SEC = int(os.getenv("MARKET_REFRESH_CLOSED_SEC", "1800"))
NEWS_REFRESH_SEC = int(os.getenv("NEWS_REFRESH_SEC", "600"))
# Limit number of stocks analysed in the batch (0 = all). Handy for local testing.
BATCH_LIMIT = int(os.getenv("BATCH_LIMIT", "0"))

# Prediction settings
HORIZON_DAYS = 10            # trading days the buy/sell call targets
MOVE_THRESHOLD = 0.03        # +/-3 % counts as a real move for the ML labels

# Optional token protecting GET /api/feedback (read by the improvement agent).
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "")

DISCLAIMER = (
    "This is an automated, educational analysis based on past prices, public fundamentals and news. "
    "It is NOT financial advice and can be wrong. Stock prices can fall as well as rise. "
    "Do your own research or consult a SEBON-licensed advisor before trading."
)

for _d in (DATA_DIR, CACHE_DIR):
    _d.mkdir(parents=True, exist_ok=True)
