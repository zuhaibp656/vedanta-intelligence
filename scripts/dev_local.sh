#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "Starting Vedanta Saathi locally on CloudTop..."
echo "  Backend API:  http://127.0.0.1:8000"
echo "  Frontend UI:  http://localhost:5173  (use SSH port-forward to localhost:5173 for browser mic/camera)"

(cd "$ROOT/backend" && .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload) &
BACK_PID=$!
(cd "$ROOT/frontend" && npm run dev) &
FRONT_PID=$!

trap "kill $BACK_PID $FRONT_PID 2>/dev/null || true" EXIT INT TERM
wait
