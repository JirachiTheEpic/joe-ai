@echo off
setlocal
title Joe AI
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Install Node.js 20 or newer from https://nodejs.org and run start.bat again.
  pause
  exit /b 1
)

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"
if errorlevel 1 (
  echo Your Node.js version is too old.
  echo Install Node.js 20 or newer from https://nodejs.org and run start.bat again.
  pause
  exit /b 1
)

echo Starting Joe at http://localhost:3000 ...
echo Keep this window open while you chat. Close it to stop Joe.
echo Training data folder: %~dp0training-data
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"
node server.js

echo.
echo Joe stopped.
pause
endlocal
