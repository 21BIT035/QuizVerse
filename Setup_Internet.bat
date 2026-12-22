@echo off
setlocal
cd /d "%~dp0"
title QUIZVERSE - Internet setup
where node.exe >nul 2>nul
if errorlevel 1 goto :node
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24 ? 0 : 1)"
if errorlevel 1 goto :node
call npm ci --no-audit --no-fund
if errorlevel 1 goto :fail
if defined PUBLIC_URL goto :done
if exist cloudflared.exe goto :done
where cloudflared.exe >nul 2>nul
if not errorlevel 1 goto :done
where winget.exe >nul 2>nul
if errorlevel 1 goto :manual
echo Installing the Cloudflare Tunnel client using Windows Package Manager.
winget install --id Cloudflare.cloudflared --exact
if errorlevel 1 goto :manual
:done
echo Setup complete. Close this window and open Start_Quizverse.bat.
pause
exit /b 0
:manual
echo Download the official Windows client from https://developers.cloudflare.com/tunnel/downloads/
echo Save it beside this file as cloudflared.exe then open Start_Quizverse.bat.
pause
exit /b 1
:node
echo Install Node.js 24 with npm from https://nodejs.org/ and run setup again.
pause
exit /b 1
:fail
echo Dependency installation failed. Check your internet connection and the messages above.
pause
exit /b 1
