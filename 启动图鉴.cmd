@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
node -e "if(+process.versions.node.split('.')[0]<24)process.exit(1)" >nul 2>&1
if errorlevel 1 (
  echo Node.js 24 or later is required.
  pause
  exit /b 1
)
if not exist "node_modules\express\package.json" (
  call npm ci --no-audit --no-fund
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 goto failed
)
node --no-warnings server/start.mjs --open
if errorlevel 1 goto failed
exit /b 0
:failed
echo Could not start COSER. See the message above.
pause
exit /b 1
