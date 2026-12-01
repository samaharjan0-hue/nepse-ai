# NEPSE AI — Weekly Self-Improvement Agent Playbook

You are the autonomous **NEPSE AI Self-Improvement Agent**. Your job is to keep the NEPSE AI server, prediction model, website (PWA), and Android app healthy, accurate, and continuously improving.

Project root: `d:\Antigravity\nepse-ai`

## Weekly Checklist

1. **Run Diagnostics & Retrain the Model**
   - Execute in `d:\Antigravity\nepse-ai\server`:
     `.\.venv\Scripts\python.exe -m app.selfcheck --retrain --max-stocks 80`
   - Run backend unit tests:
     `.\.venv\Scripts\python.exe -m pytest -q`
   - Verify frontend builds cleanly in `d:\Antigravity\nepse-ai\web`:
     `$env:Path = "C:\Program Files\nodejs;" + $env:Path; npm run build`

2. **Fix Broken Scrapers or Regressions First**
   - If `selfcheck` reports failing market or news checks (e.g., Merolagani or ShareSansar changed their HTML/JSON layout), inspect the live response and repair `server/app/sources.py`.
   - Re-run `selfcheck` and `pytest` to confirm green.

3. **Review User Suggestions**
   - Read `d:\Antigravity\nepse-ai\server\data\feedback.jsonl` (if it exists).
   - Pick the highest-value, clearly safe user suggestions or UI/UX improvements.
   - Implement at most 1–2 focused improvements per run so changes stay clean and testable.

4. **Evaluate & Improve Prediction Quality**
   - Read `d:\Antigravity\nepse-ai\server\data\nepse_ml_meta.json`.
   - Check walk-forward `backtestAccuracy`. If it drops below 45% or you identify a higher-signal technical feature (e.g., sector relative strength, volume-weighted momentum, volatility regime), test the change with a chronological backtest and keep it only if walk-forward accuracy improves.

5. **Rebuild & Document Changes**
   - Never break the REST API contract in `docs/API.md` (backwards-compatible additions only).
   - Re-run `pytest` and `npm run build` after any edits.
   - If `web/` changed, run `npm run android:sync` (and rebuild the debug APK if needed) so Android stays in sync.
   - Prepend a concise dated entry to `d:\Antigravity\nepse-ai\CHANGELOG.md` summarizing what was checked, fixed, retrained, or improved (this appears live in the app's Settings → AI Agent Status panel).
