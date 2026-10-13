#!/bin/bash
echo "==================================================="
echo "    STEVE AI ASSISTANT - LOCAL ENGINE LAUNCHER"
echo "==================================================="
echo ""
echo "[1/2] Starting Steve Local Gemma Engine..."
(
  cd engine || exit 1
  if [ -f ".venv/bin/activate" ]; then
    source .venv/bin/activate
  fi
  python app.py
) &
ENGINE_PID=$!

sleep 3

echo ""
echo "[2/2] Starting Cloudflare Tunnel..."
echo "Copy the https://*.trycloudflare.com URL and paste it into Steve dashboard."
npx cloudflared tunnel --url http://127.0.0.1:8000

# Cleanup engine process when tunnel exits
kill $ENGINE_PID 2>/dev/null
