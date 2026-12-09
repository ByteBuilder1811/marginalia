#!/usr/bin/env bash
# Re-capture the main screens with headless Chrome. The app must be running on :8000.
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
OUT=artifacts/ui-review
mkdir -p "$OUT"
shot() { # name width height path
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-prefers-reduced-motion \
    --window-size="$2,$3" --virtual-time-budget=6000 --screenshot="$PWD/$OUT/$1.png" "http://127.0.0.1:${PORT:-8000}$4" >/dev/null 2>&1
  echo "$OUT/$1.png"
}
shot 01-overview 1440 1300 "/?nointro"
shot 00-entrance 1440 900 /
shot 02-investigations 1440 900 /applications
shot 03-workspace 1440 900 /applications/APP-1042
shot 04-evidence-explorer 1440 900 /applications/APP-1042/evidence
shot 05-report 1440 1300 /applications/APP-1042/report
shot 06-review-queue 1440 900 /review
shot 07-evaluation-lab 1440 1300 /eval
shot 08-settings 1440 900 /settings
shot 09-intake 1440 900 /intake
shot 10-tablet-workspace 900 1000 /applications/APP-1042
shot 11-narrow-overview 500 1100 "/?nointro"
shot 12-workspace-wide 1600 950 /applications/APP-1042
shot 13-evidence-board 1440 1100 /applications/APP-1042/board
