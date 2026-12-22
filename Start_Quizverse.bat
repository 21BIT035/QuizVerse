@echo off
setlocal
cd /d "%~dp0"
title QUIZVERSE - Internet arena
where node.exe >nul 2>nul
if errorlevel 1 goto :neednode
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24 ? 0 : 1)"
if errorlevel 1 goto :neednode
if not exist node_modules\.package-lock.json (
  echo First run - installing dependencies. Internet access is needed for setup.
  call npm ci --no-audit --no-fund
  if errorlevel 1 goto :failed
)
if defined PUBLIC_URL goto :ready
if exist cloudflared.exe goto :ready
where cloudflared.exe >nul 2>nul
if errorlevel 1 (
  echo Cloudflare Tunnel is required for internet invitations.
  echo Run Setup_Internet.bat once, then reopen Start_Quizverse.bat.
  pause
  exit /b 1
)
:ready
if not defined PORT set PORT=3000
echo Keep this window open. Save the one-time password printed on the first launch.
echo Open http://127.0.0.1:%PORT%/login on this computer.
echo Host a quiz and use Invite to copy the separate link and code.
node server\index.js
if errorlevel 1 goto :failed
exit /b
:neednode
echo Install Node.js 24 LTS with npm, then run this file again.
pause
exit /b 1
:failed
echo Startup failed. Check the message above, your Node version and the port.
pause
exit /b 1
