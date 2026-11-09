@echo off
echo =====================================================================
echo  Steve Brain 2 Windows Startup Uninstaller
echo =====================================================================
echo.

set "TARGET_VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Steve_Gemma_Brain2.vbs"

if exist "%TARGET_VBS%" (
    del /f /q "%TARGET_VBS%"
    echo [SUCCESS] Removed %TARGET_VBS% from Windows Startup.
) else (
    echo [INFO] No startup hook found at %TARGET_VBS%.
)

echo.
echo Press any key to exit.
pause >nul

