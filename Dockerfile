# Multi-stage Dockerfile for NEPSE AI (Frontend PWA + FastAPI Backend + AI Predictor)
# Works on Render, Railway, Fly.io, Google Cloud Run, or local Docker.

FROM node:22-slim AS web-builder
WORKDIR /app/web
COPY web/package.json ./
RUN npm install --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.12-slim AS runtime
WORKDIR /app/server

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DATA_DIR=/app/server/data \
    WEB_DIST=/app/web/dist \
    CHANGELOG_FILE=/app/CHANGELOG.md \
    ENABLE_SCHEDULER=1

COPY server/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY server/app ./app
COPY CHANGELOG.md /app/CHANGELOG.md
COPY --from=web-builder /app/web/dist /app/web/dist

RUN mkdir -p /app/server/data/cache

EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
