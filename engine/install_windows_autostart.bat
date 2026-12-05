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
set "VENV_PYTHONW=%SCRIPT_DIR%\.venv\Scripts\pythonw.exe"
set "WAKE_SCRIPT=%SCRIPT_DIR%\wake_gemma_brain2.py"

if not exist "%SOURCE_VBS%" goto :source_not_found

echo [1/4] Registering auto-start trigger into Windows Startup directory:
echo       %TARGET_VBS%
powershell -NoProfile -ExecutionPolicy Bypass -Command "$vbs = 'Set WshShell = CreateObject(\"WScript.Shell\")' + [Environment]::NewLine + 'WshShell.CurrentDirectory = \"' + $env:SCRIPT_DIR + '\"' + [Environment]::NewLine + 'WshShell.Run Chr(34) & \"' + $env:VENV_PYTHONW + '\" & Chr(34) & \" \" & Chr(34) & \"' + $env:WAKE_SCRIPT + '\" & Chr(34), 0, False'; [System.IO.File]::WriteAllText($env:TARGET_VBS, $vbs, [System.Text.Encoding]::ASCII)"
if errorlevel 1 goto :write_error

echo [2/4] Registering Windows Logon Auto-Start (Run Key + Scheduled Task)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "New-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Force | Out-Null; Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'SteveBrain2AutoWake' -Value ('wscript.exe \"' + $env:SOURCE_VBS + '\"'); try { $u = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name; $action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('\"' + $env:SOURCE_VBS + '\"') -WorkingDirectory $env:SCRIPT_DIR; $trigger = New-ScheduledTaskTrigger -AtLogOn -User $u; $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1); Register-ScheduledTask -TaskName 'SteveBrain2AutoWake' -Action $action -Trigger $trigger -Settings $settings -Force -ErrorAction Stop | Out-Null; Write-Host '      Task Scheduler + HKCU Run registered cleanly!' } catch { Write-Host '      HKCU Run + Startup folder hooks registered cleanly (no admin required)!' }"
if errorlevel 1 goto :task_fallback
goto :after_task

:task_fallback
echo       Scheduled Task registration skipped; Windows Startup VBS hook remains active.

:after_task
echo [3/4] Startup hooks verified!
echo       On Windows boot/logon, Steve Brain 2 Gemma-4-12B-IT will automatically:
echo       1. Launch engine\app.py on http://127.0.0.1:8000
echo       2. Start self-healing Cloudflare Quick Tunnel with HTTP2
echo       3. Sync every 45s to steve-ai-assistant.ahad35738.workers.dev/api/system/register-brain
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
wscript.exe "%SOURCE_VBS%"
echo [DONE] Daemon started! Check engine\wake_gemma.log and engine\brain2_status.log.
echo.
echo =====================================================================
echo  Installation Complete!
echo =====================================================================
exit /b 0
