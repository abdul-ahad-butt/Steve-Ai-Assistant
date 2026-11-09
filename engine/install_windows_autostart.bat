@echo off
setlocal enabledelayedexpansion

echo =====================================================================
echo  Steve Brain 2 (Local Gemma-12B) Windows Startup Auto-Wake Installer
echo =====================================================================
echo.

set "SCRIPT_DIR=%~dp0"
:: Remove trailing backslash if present
if "%SCRIPT_DIR:~-1%"=="\" set "SCRIPT_DIR=%SCRIPT_DIR:~0,-1%"

set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "TARGET_VBS=%STARTUP_DIR%\Steve_Gemma_Brain2.vbs"
set "SOURCE_VBS=%SCRIPT_DIR%\run_hidden.vbs"

if not exist "%SOURCE_VBS%" (
    echo [ERROR] Could not find %SOURCE_VBS%!
    pause
    exit /b 1
)

echo [1/3] Registering auto-start trigger into Windows Startup directory:
echo       %TARGET_VBS%
echo.

:: Create trampoline VBS in user's Startup folder
(
    echo ' Auto-generated startup trampoline for Steve Brain 2
    echo Set objShell = CreateObject^("WScript.Shell"^)
    echo objShell.Run "wscript.exe """ ^& "%SOURCE_VBS%" ^& """", 0, False
) > "%TARGET_VBS%"

if %ERRORLEVEL% EQU 0 (
    echo [2/3] [SUCCESS] Startup hook installed successfully!
    echo       Whenever your PC boots up or restarts, Steve Brain 2 will automatically:
    echo       1. Launch engine/app.py on http://127.0.0.1:8000
    echo       2. Spin up Cloudflare Tunnel ^(cloudflared^)
    echo       3. Register the live tunnel URL to steve-ai-assistant.pages.dev
    echo.
) else (
    echo [ERROR] Failed to write startup file. Please run as Administrator.
    pause
    exit /b 1
)

echo [3/3] Would you like to launch Steve Brain 2 right now in the background?
set /p START_NOW="Launch now? (Y/N, default Y): "
if /i "%START_NOW%"=="" set START_NOW=Y
if /i "%START_NOW%"=="Y" (
    echo Launching Steve Brain 2 silently in the background...
    wscript.exe "%SOURCE_VBS%"
    echo [DONE] Daemon started! You can check engine\wake_gemma.log for live status.
)

echo.
echo =====================================================================
echo  Installation Complete! Press any key to exit.
echo =====================================================================
pause >nul

