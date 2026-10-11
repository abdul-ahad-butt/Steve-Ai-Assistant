@echo off
REM Run Steve Inference Engine on Windows
cd /d "%~dp0"

if exist ".venv\Scripts\activate.bat" (
    call .venv\Scripts\activate.bat
)

if "%PORT%"=="" set PORT=8000
if "%HOST%"=="" set HOST=127.0.0.1

echo [STEVE-ENGINE] Launching Steve Inference Engine on http://%HOST%:%PORT%...
python app.py
pause
