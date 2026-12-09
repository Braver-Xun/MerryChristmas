@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 LTS ^(24.12 or newer^) and run this file again.
  pause
  exit /b 1
)
if not exist "node_modules\jpeg-js\package.json" (
  call npm.cmd ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node.exe service/local.mjs
if errorlevel 1 pause
