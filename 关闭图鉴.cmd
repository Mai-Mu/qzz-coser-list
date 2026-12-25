@echo off
setlocal
cd /d "%~dp0" || exit /b 1
chcp 65001 >nul
node --no-warnings server/stop.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
exit /b 0
