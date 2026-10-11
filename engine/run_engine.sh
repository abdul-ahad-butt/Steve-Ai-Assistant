#!/usr/bin/env bash
# Run Steve Inference Engine
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null 2>&1 && pwd )"
cd "$DIR"

if [ -d ".venv" ]; then
    source .venv/bin/activate
elif [ -d ".venv/Scripts" ]; then
    source .venv/Scripts/activate
fi

export PORT="${PORT:-8000}"
export HOST="${HOST:-0.0.0.0}"

echo "Starting Steve Local Model Connector on http://${HOST}:${PORT}..."
python app.py
