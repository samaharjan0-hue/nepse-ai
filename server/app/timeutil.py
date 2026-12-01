"""Nepal time helpers and NEPSE trading-hours logic."""
from __future__ import annotations

from datetime import datetime, time, timedelta, timezone

NPT = timezone(timedelta(hours=5, minutes=45), name="NPT")

# NEPSE trades Sunday-Thursday, 11:00-15:00 Nepal time.
# Python weekday(): Mon=0 ... Sun=6
TRADING_WEEKDAYS = {6, 0, 1, 2, 3}
OPEN_T = time(11, 0)
CLOSE_T = time(15, 0)


def now_npt() -> datetime:
    return datetime.now(NPT)


def iso(dt: datetime | None) -> str | None:
    return dt.isoformat(timespec="seconds") if dt else None


def is_trading_day(d: datetime | None = None) -> bool:
    d = d or now_npt()
    return d.weekday() in TRADING_WEEKDAYS


def is_market_open(d: datetime | None = None) -> bool:
    d = d or now_npt()
    return is_trading_day(d) and OPEN_T <= d.time() < CLOSE_T


def ts_to_npt_date(ts: int | float) -> str:
    return datetime.fromtimestamp(float(ts), NPT).strftime("%Y-%m-%d")
