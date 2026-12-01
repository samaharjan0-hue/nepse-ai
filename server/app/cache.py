"""Tiny JSON disk cache so restarts are fast and sources are not hammered."""
from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from .config import CACHE_DIR


def _path(key: str) -> Path:
    safe = "".join(c if c.isalnum() or c in "-_." else "_" for c in key)
    return CACHE_DIR / f"{safe}.json"


def get(key: str, max_age_sec: float | None = None) -> Any | None:
    p = _path(key)
    if not p.exists():
        return None
    if max_age_sec is not None and time.time() - p.stat().st_mtime > max_age_sec:
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return None


def put(key: str, value: Any) -> None:
    p = _path(key)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)


def age(key: str) -> float | None:
    p = _path(key)
    return time.time() - p.stat().st_mtime if p.exists() else None
