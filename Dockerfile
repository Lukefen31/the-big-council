FROM python:3.11-slim AS api
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py public_api.py mcp_server.py publication.py ./
USER 65534:65534
ENV PYTHONDONTWRITEBYTECODE=1
ENV KINGDOM_DB=/data/kingdom.sqlite3
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8767"]

FROM node:22-alpine AS build
WORKDIR /website
COPY website/package*.json ./
RUN npm ci
COPY website/ ./
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine AS web
COPY deploy/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /website/dist/ /usr/share/nginx/html/
