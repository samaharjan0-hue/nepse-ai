# NEPSE AI — Changelog

This file is automatically updated by the **NEPSE AI Self-Improvement Agent** whenever the model or application evolves.

## v1.1.0 — 2026-12-02
- Added **Entry Zone (High & Low)**, **Stop Loss**, **Target 1 (Profit Exit)**, and **Target 2 (Full Profit Exit)** horizontal lines directly onto the interactive stock price chart with `%` gain/risk labels and auto-scaling.
- Added **Watchlist Entry → Exit Trade Tracker & Alert Engine**: when a watched stock reaches its Entry Zone, NEPSE AI automatically locks the entry price, adjusts/arms Stop Loss, Target 1, and Target 2 alerts, and trails Stop Loss to breakeven once Target 1 profit is hit.
- Added inline **Alter Levels** editor on both the Stock Chart and Watchlist cards, plus a global **Trade Alerts Bell**, live toast popups, chime, and device/browser notifications.

## v1.0.1 — 2026-12-01
- Fixed Merolagani live table column mapping (`High`, `Low`, `Open`) so **Open**, **Day High**, and **Day Low** match official NEPSE trading figures across all stocks.
- Added safety invariant guard and regression unit test to prevent High/Low inversions.

## v1.0.0 — 2026-12-01
- Initial release of **NEPSE AI** (Backend Server, Web PWA, and Android APK).
- Real-time NEPSE market overview, 52-week interactive charts (SMA20/50/200, Bollinger Bands, RSI, MACD), and stock-code search.
- Explainable AI Buy/Sell engine combining technical rules, walk-forward Gradient Boosting ML model, fundamentals, and daily NEPSE news sentiment with full reasoning, trade plan, and 1W / 1M / 3M outcome probability fan chart.
- Daily automated data refresh, news aggregation (Merolagani + ShareSansar), and ML retraining.
- Weekly autonomous improvement agent configured to read user suggestions, run diagnostics, and upgrade the app.
