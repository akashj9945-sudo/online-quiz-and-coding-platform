@echo off
cd /d "%~dp0"
REM This script installs dependencies (first time) and starts the combined backend on port 5000.

echo.
echo === Starting CodeQuest Combined Backend (Auth + Quiz + Java Compiler) on port 5000 ===
echo.

IF NOT EXIST node_modules (
  echo Installing NPM dependencies...
  npm install
  if %errorlevel% neq 0 (
    echo.
    echo NPM install failed. Please check errors above.
    pause
    exit /b 1
  )
)

echo.
echo Using environment from .env (if present). Example .env.example is included.
echo.

node server.js

echo.
echo Backend stopped.
pause
