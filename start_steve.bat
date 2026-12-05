@echo off
title Steve AI Assistant - Local Launcher
echo ===================================================
echo     STEVE AI ASSISTANT - LOCAL ENGINE LAUNCHER
echo ===================================================
echo.
echo [1/2] Starting Steve Local Gemma Engine (127.0.0.1:8000)...
start "Steve Inference Engine" cmd /k "cd engine && if exist .venv\Scripts\activate.bat (call .venv\Scripts\activate.bat) && python app.py"

echo Waiting 3 seconds for engine to bind...
timeout /t 3 /nobreak >nul

echo.
echo [2/2] Starting Cloudflare Tunnel (Metrics on 127.0.0.1:20242)...
echo ---------------------------------------------------
echo Live tunnel URL auto-registers with Steve Worker!
echo ---------------------------------------------------
echo.
npx cloudflared tunnel --metrics 127.0.0.1:20242 --url http://127.0.0.1:8000
pause
