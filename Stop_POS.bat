@echo off
title Stop Lassi Town POS
echo ===================================================
echo             Stopping Lassi Town POS                
echo ===================================================
taskkill /f /im LassiTownServer.exe >nul 2>&1
taskkill /f /im ngrok.exe >nul 2>&1
taskkill /f /im cloudflared.exe >nul 2>&1
echo POS services stopped cleanly.
timeout /t 2 /nobreak >nul
