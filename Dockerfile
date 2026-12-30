FROM node:24-bookworm-slim AS dashboard
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.14-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m lab && mkdir vault && chown lab vault
COPY backend/ backend/
COPY db/ db/
COPY --from=dashboard /app/web/dist web/dist
USER lab
CMD ["sh","-c","python -m backend.seed && exec uvicorn backend.main:app --host 0.0.0.0 --port 8000"]
