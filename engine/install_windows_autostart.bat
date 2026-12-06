@echo off
setlocal

echo =====================================================================
echo  Steve Brain 2 (Local Qwen2.5-Coder-7B / Ollama) Auto-Wake Installer
echo =====================================================================
echo.

set "SCRIPT_DIR=%~dp0"
if "%SCRIPT_DIR:~-1%"=="\" set "SCRIPT_DIR=%SCRIPT_DIR:~0,-1%"

set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "TARGET_VBS=%STARTUP_DIR%\Steve_Gemma_Brain2.vbs"
set "SOURCE_VBS=%SCRIPT_DIR%\run_hidden.vbs"
set "VENV_PYTHONW=%SCRIPT_DIR%\.venv\Scripts\pythonw.exe"
set "WAKE_SCRIPT=%SCRIPT_DIR%\wake_gemma_brain2.py"

if not exist "%SOURCE_VBS%" goto :source_not_found

echo [1/4] Stopping stale daemons ^& cleaning duplicate legacy auto-start entries...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { ($_.CommandLine -like '*wake_gemma_brain2.py*' -or $_.CommandLine -like '*uvicorn app:app*' -or $_.CommandLine -like '*cloudflared*127.0.0.1:8000*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Remove-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'SteveBrain2AutoWake' -ErrorAction SilentlyContinue; if (Test-Path $env:TARGET_VBS) { Remove-Item -Force -Path $env:TARGET_VBS -ErrorAction SilentlyContinue }"

echo [2/4] Registering single clean logon trigger (Scheduled Task: SteveBrain2AutoWake)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$u = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name; $action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('\"' + $env:SOURCE_VBS + '\"') -WorkingDirectory $env:SCRIPT_DIR; $trigger = New-ScheduledTaskTrigger -AtLogOn -User $u; $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -Hidden; Register-ScheduledTask -TaskName 'SteveBrain2AutoWake' -Action $action -Trigger $trigger -Settings $settings -Force -ErrorAction Stop | Out-Null; Write-Host '      Task Scheduler trigger registered cleanly (battery-safe, unlimited PT0S, hidden)!'"
if errorlevel 1 goto :task_fallback
goto :after_task

:task_fallback
echo       Scheduled Task unavailable; falling back to single Startup VBS hook:
echo       %TARGET_VBS%
powershell -NoProfile -ExecutionPolicy Bypass -Command "$vbs = 'Set WshShell = CreateObject(\"WScript.Shell\")' + [Environment]::NewLine + 'WshShell.CurrentDirectory = \"' + $env:SCRIPT_DIR + '\"' + [Environment]::NewLine + 'WshShell.Run Chr(34) & \"' + $env:VENV_PYTHONW + '\" & Chr(34) & \" \" & Chr(34) & \"' + $env:WAKE_SCRIPT + '\" & Chr(34), 0, False'; [System.IO.File]::WriteAllText($env:TARGET_VBS, $vbs, [System.Text.Encoding]::ASCII)"
if errorlevel 1 goto :write_error

:after_task
echo [3/4] Startup hooks verified!
echo       On Windows boot/logon (AC or battery), Local Brain 2 (Qwen2.5-Coder-7B / E:\Ollama) will automatically:
echo       1. Launch E:\Ollama\ollama.exe serve with E:\Ollama\models + q8_0 + 4096 ctx
echo       2. Launch engine\app.py on http://127.0.0.1:8000
echo       3. Start self-healing Cloudflare Quick Tunnel with HTTP2
echo       4. Sync every 45s to steve-ai-assistant.ahad35738.workers.dev/api/system/register-brain
echo.
goto :step_launch

:source_not_found
echo [ERROR] Could not find %SOURCE_VBS%
exit /b 1

:write_error
echo [ERROR] Failed to write startup file in %STARTUP_DIR%
exit /b 1

:step_launch
echo [4/4] Launching Steve Brain 2 silently in the background...
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { Start-ScheduledTask -TaskName 'SteveBrain2AutoWake' -ErrorAction Stop } catch { Start-Process -FilePath 'wscript.exe' -ArgumentList ([char]34 + $env:SOURCE_VBS + [char]34) -WorkingDirectory $env:SCRIPT_DIR -WindowStyle Hidden }"
echo [DONE] Daemon started! Check engine\wake_gemma.log and engine\brain2_status.log.
echo.
echo =====================================================================
echo  Installation Complete!
echo =====================================================================
exit /b 0
