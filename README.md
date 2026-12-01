# NEPSE AI — Stock Analysis, 52-Week Charts & Explainable AI Predictor

**NEPSE AI** is a complete Nepal Stock Exchange (NEPSE) market analysis platform built on your `D:\Antigravity\nepse-ai` drive, featuring:

- **Backend Server (`server/`)**: Python FastAPI server with live NEPSE quotes, 52-week adjusted OHLCV history, fundamentals, daily news aggregation (Merolagani + ShareSansar), sentiment scoring, and a self-training AI prediction engine.
- **Website & Installable PWA (`web/`)**: Modern responsive React + TypeScript app with TradingView charts (SMA20/50/200, Bollinger Bands, RSI, MACD), instant stock-code search, AI Buy/Sell reasoning, trade plans, and 1W / 1M / 3M outcome probability fan charts.
- **Android App (`web/android/` & `dist/NEPSE-AI-debug.apk`)**: Packaged with Capacitor so you can install it directly on Android phones.
- **Worldwide Cloud Hosting (`Dockerfile`, `render.yaml`)**: Ready for free 24/7 cloud hosting on Render, Railway, or Fly.io so anyone around the world can use it even when your PC is off.
- **Self-Updating & Self-Growing AI Agents**:
  1. **Daily AI Agent (built-in scheduler)**: Refreshes market data every minute during NEPSE hours (Sun–Thu, 11:00–15:00 NPT), updates news every 10 minutes, and retrains the Gradient Boosting ML model + re-scores stocks every trading day after close (15:25 NPT).
  2. **Weekly Self-Improvement Agent**: Scheduled Antigravity automation that reviews user suggestions submitted in the app, runs diagnostics, fixes scraper breakages, improves features, and updates `CHANGELOG.md`.

---

## 1. Run Locally on Your PC (D: Drive)

Double-click or run in PowerShell:
```powershell
powershell -ExecutionPolicy Bypass -File D:\Antigravity\nepse-ai\start-local.ps1
```
Then open **http://localhost:8000** in your browser.
To test from your Android phone on the same Wi-Fi, open the Android app → **Settings** → set Server URL to `http://<YOUR-PC-IP>:8000` (printed by `start-local.ps1`).

---

## 2. Host Online Free (Worldwide 24/7 Access)

To make your website and Android app accessible from anywhere in the world even when your PC is off:

1. **Install Git** (if not installed yet): download from https://git-scm.com/download/win (or run `winget install Git.Git` as Administrator).
2. **Push `D:\Antigravity\nepse-ai` to a GitHub repository**:
   ```powershell
   cd D:\Antigravity\nepse-ai
   git init
   git add .
   git commit -m "Initial NEPSE AI release"
   git branch -M main
   git remote add origin https://github.com/<your-username>/nepse-ai.git
   git push -u origin main
   ```
3. **Deploy on Render (Free)**:
   - Sign in at https://render.com → **New +** → **Blueprint** → connect your `nepse-ai` repo.
   - Render automatically detects `render.yaml` and `Dockerfile`, builds both the frontend and backend, and gives you a live HTTPS URL like `https://nepse-ai.onrender.com`.
   - *(Optional)* To prevent Render's free tier from sleeping during NEPSE market hours, set up a free ping at https://uptimerobot.com hitting `https://nepse-ai.onrender.com/api/health` every 14 minutes.
4. **Connect your Android APK to the Cloud Server**:
   - Open the NEPSE AI Android app → **Settings** → paste `https://nepse-ai.onrender.com` into **Server URL** → tap **Test Connection** → Save.
   - Or rebuild the APK with the cloud URL baked in:
     ```powershell
     cd D:\Antigravity\nepse-ai\web
     $env:VITE_API_BASE="https://nepse-ai.onrender.com"
     npm run android:sync
     npm run android:apk
     ```

---

## 3. Install on Android

- **Option A — Install the APK**: Copy `D:\Antigravity\nepse-ai\dist\NEPSE-AI-debug.apk` to your Android phone and open it to install (allow "Install unknown apps" if prompted).
- **Option B — Install as PWA**: Visit your deployed website URL in Chrome on Android and tap **Add to Home Screen / Install App**.

---

## 4. Self-Updating & Self-Growing AI Agents

- **Daily data & ML retraining**: Runs automatically inside the server (`APScheduler`). You can also trigger it manually anytime:
  ```powershell
  powershell -ExecutionPolicy Bypass -File D:\Antigravity\nepse-ai\agents\daily_retrain.ps1
  ```
- **Weekly self-improvement agent**: Enable **NEPSE AI Weekly Self-Improver** in Antigravity's Automations dashboard. Submit feature requests or change ideas anytime inside the app under **Settings → Suggest a change** — the weekly agent reads them automatically!

---

## Disclaimer
NEPSE AI is an educational analytical tool based on historical prices, public financial metrics, and news headlines. It is **not** licensed financial advice. Always verify information and consult a SEBON-licensed advisor before investing.
