@echo off
setlocal

echo =====================================================================
echo  Steve Brain 2 (Local Gemma-12B) Windows Startup Auto-Wake Installer
echo =====================================================================
echo.

set "SCRIPT_DIR=%~dp0"
if "%SCRIPT_DIR:~-1%"=="\" set "SCRIPT_DIR=%SCRIPT_DIR:~0,-1%"

set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "TARGET_VBS=%STARTUP_DIR%\Steve_Gemma_Brain2.vbs"
set "SOURCE_VBS=%SCRIPT_DIR%\run_hidden.vbs"

if not exist "%SOURCE_VBS%" goto :source_not_found

echo [1/3] Registering auto-start trigger into Windows Startup directory:
echo       %TARGET_VBS%
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command "$vbs = 'Set WshShell = CreateObject(\"WScript.Shell\")' + [Environment]::NewLine + 'WshShell.CurrentDirectory = \"' + $env:SCRIPT_DIR + '\"' + [Environment]::NewLine + 'WshShell.Run Chr(34) & \"' + $env:SCRIPT_DIR + '\.venv\Scripts\pythonw.exe\" & Chr(34) & \" \" & Chr(34) & \"' + $env:SCRIPT_DIR + '\wake_gemma_brain2.py\" & Chr(34), 0, False'; [System.IO.File]::WriteAllText($env:TARGET_VBS, $vbs, [System.Text.Encoding]::ASCII)"

if %ERRORLEVEL% NEQ 0 goto :write_error

echo [2/3] [SUCCESS] Startup hook installed successfully!
echo       Whenever your PC boots up or restarts, Steve Brain 2 will automatically:
echo       1. Launch engine/app.py on http://127.0.0.1:8000
echo       2. Spin up Cloudflare Tunnel (cloudflared)
echo       3. Register the live tunnel URL to steve-ai-assistant.pages.dev
echo.
goto :step_launch

:source_not_found
echo [ERROR] Could not find %SOURCE_VBS%!
exit /b 1

:write_error
echo [ERROR] Failed to write startup file. Please run as Administrator.
exit /b 1

:step_launch
echo [3/3] Launching Steve Brain 2 silently in the background...
wscript.exe "%SOURCE_VBS%"
echo [DONE] Daemon started! You can check engine\wake_gemma.log for live status.

echo.
echo =====================================================================
echo  Installation Complete!
echo =====================================================================


