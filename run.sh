#!/usr/bin/env bash
# BuildersFrame launcher: installs deps, sets up SMTP once (asks locally, nothing is sent anywhere), starts the server.
# Usage: put this file in the project root, then:  bash run.sh        (add "dev" to print OTP codes in this terminal instead of emailing)
set -e
cd "$(dirname "$0")"
PY=$(command -v python3 || command -v python || true)
[ -z "$PY" ] && { echo "Python 3 is required: https://www.python.org/downloads/"; exit 1; }
[ -f backend/server.py ] || { echo "Run this from the BuildersFrame project root (backend/server.py not found)."; exit 1; }

if [ ! -d .venv ]; then echo "Creating virtual environment…"; "$PY" -m venv .venv; fi
# shellcheck disable=SC1091
source .venv/bin/activate
[ -f requirements.txt ] && pip install -q -r requirements.txt || pip install -q tornado

if [ "$1" = "dev" ]; then
  export BF_DEV_OTP_CONSOLE=true
  echo "Dev mode: verification codes will be printed in this terminal."
elif ! grep -qE '^SMTP_HOST=.+' .env 2>/dev/null || ! grep -qE '^SMTP_PASS=.+' .env 2>/dev/null; then
  echo; echo "SMTP is not configured yet. For Gmail use an App Password: https://myaccount.google.com/apppasswords"
  python backend/setup_smtp.py
fi
grep -qxF ".env" .gitignore 2>/dev/null || echo ".env" >> .gitignore   # never commit credentials

PORT_VAL=${PORT:-8000}
echo; echo "Starting BuildersFrame on http://localhost:${PORT_VAL}  (Ctrl+C to stop)"
( sleep 2; command -v open >/dev/null && open "http://localhost:${PORT_VAL}" || command -v xdg-open >/dev/null && xdg-open "http://localhost:${PORT_VAL}" ) >/dev/null 2>&1 &
exec python backend/server.py
