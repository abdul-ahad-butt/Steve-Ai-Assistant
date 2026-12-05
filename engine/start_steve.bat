@echo off
setlocal
set "ENGINE_DIR=%~dp0"
if "%ENGINE_DIR:~-1%"=="\" set "ENGINE_DIR=%ENGINE_DIR:~0,-1%"
cd /d "%ENGINE_DIR%"

if exist "%ENGINE_DIR%\.venv\Scripts\python.exe" (
  "%ENGINE_DIR%\.venv\Scripts\python.exe" "%ENGINE_DIR%\wake_gemma_brain2.py"
) else (
  python "%ENGINE_DIR%\wake_gemma_brain2.py"
)
