@echo off
setlocal
cd /d "%~dp0"
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or newer from https://nodejs.org and open Start.cmd again.
  pause
  exit /b 1
)
node.exe studio.mjs
if errorlevel 1 pause

