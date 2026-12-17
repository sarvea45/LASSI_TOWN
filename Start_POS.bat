@echo off
title Lassi Town POS - Server ^& Mobile Tunnel
cd /d "%~dp0"

echo ===================================================
echo           Starting Lassi Town POS System
echo ===================================================

:: 0. Stop any stale server or tunnel instances on port 8000
taskkill /f /im LassiTownServer.exe >nul 2>&1
taskkill /f /im ngrok.exe >nul 2>&1
taskkill /f /im cloudflared.exe >nul 2>&1

:: 1. Launch Native POS Server in its own hidden window (isolated from this console)
echo [1/3] Starting Lassi Town native server...
if exist "%~dp0LassiTownServer\LassiTownServer.exe" (
    powershell -NoProfile -Command "Start-Process -FilePath '%~dp0LassiTownServer\LassiTownServer.exe' -WorkingDirectory '%~dp0LassiTownServer' -WindowStyle Hidden"
) else if exist "%~dp0dist\LassiTownServer\LassiTownServer.exe" (
    powershell -NoProfile -Command "Start-Process -FilePath '%~dp0dist\LassiTownServer\LassiTownServer.exe' -WorkingDirectory '%~dp0dist\LassiTownServer' -WindowStyle Hidden"
) else (
    echo Server executable not found. Running Python server...
    start "" /b py server.py
)

:: 2. Wait up to 45 seconds for POS server to respond on port 8000
echo [2/3] Waiting for POS system to initialize...
powershell -NoProfile -Command "$ready=$false; for ($i=0; $i -lt 90; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { $ready=$true; break } } catch {}; Start-Sleep -Milliseconds 500 }; if (-not $ready) { exit 1 }"
if %ERRORLEVEL% NEQ 0 (
    echo [!] POS server is taking longer than expected. Check LassiTownServer\server.log if UI does not load.
)

:: 3. Launch Desktop POS in Chromeless Standalone App Mode
echo [3/3] Launching Lassi Town POS in Standalone App Mode...
set "POS_URL=http://localhost:8000"
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app=%POS_URL%
) else if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" --app=%POS_URL%
) else if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
    start "" "%LocalAppData%\Google\Chrome\Application\chrome.exe" --app=%POS_URL%
) else if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=%POS_URL%
) else if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app=%POS_URL%
) else (
    start "" "%POS_URL%"
)

echo.
echo ===================================================
echo          Lassi Town POS Active ^& Running
echo ===================================================
echo Default Admin PIN: 1234
echo Local URL: http://localhost:8000
echo.

set "NGROK_DOMAIN=https://purebred-snorkel-heroism.ngrok-free.dev"
set "NGROK_CMD="
if exist "%~dp0ngrok.exe" (
    set "NGROK_CMD=%~dp0ngrok.exe"
) else (
    where ngrok >nul 2>&1 && set "NGROK_CMD=ngrok"
)

if defined NGROK_CMD (
    echo Starting Permanent ngrok Mobile Tunnel...
    echo Permanent Mobile URL: %NGROK_DOMAIN%
    echo Keep this window minimized while using mobile devices.
    echo.
    "%NGROK_CMD%" http 8000 --url "%NGROK_DOMAIN%"
    if errorlevel 1 (
        echo.
        echo [!] ngrok exited with an error. If this is your first time, run:
        echo     ngrok config add-authtoken YOUR_NGROK_AUTHTOKEN
        pause
    )
) else if exist "%~dp0cloudflared.exe" (
    echo ngrok not found; starting temporary Cloudflare Mobile Tunnel...
    echo Waiter tablets/phones can connect using the URL below.
    echo.
    "%~dp0cloudflared.exe" tunnel --url http://localhost:8000
) else (
    echo Tunnel executable not found. Running in local network mode.
    pause
)
