#!/usr/bin/env bash
# Install if needed, build the UI and serve everything on http://127.0.0.1:8000
set -euo pipefail
cd "$(dirname "$0")/.."
PY="${PYTHON:-python3.13}"
command -v "$PY" >/dev/null || PY=python3
[ -d .venv ] || "$PY" -m venv .venv
.venv/bin/pip install -q -r backend/requirements.txt
[ -d frontend/node_modules ] || (cd frontend && npm install)
(cd frontend && npm run build)
exec .venv/bin/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
