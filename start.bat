@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Install it from https://nodejs.org and run start.bat again.
  pause
  exit /b 1
)

echo Starting Joe at http://localhost:3000 ...
echo Keep this window open while you chat. Close it to stop Joe.
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"
node server.js

echo.
echo Joe stopped.
pause
endlocal
