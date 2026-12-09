FROM node:24-slim AS ui
WORKDIR /ui
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim
WORKDIR /app
COPY backend/requirements-deploy.txt ./
RUN pip install --no-cache-dir -r requirements-deploy.txt
COPY backend/ backend/
COPY --from=ui /ui/dist frontend/dist
RUN useradd --create-home app && chown -R app /app
USER app
# Public demo by default. Data lives in the container and is re-seeded on each fresh start.
ENV CT_PUBLIC_DEMO=1 PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port ${PORT}"]
