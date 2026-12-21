@echo off
rem ============================================================
rem  ROSGO2Web dev launcher (ASCII only - cmd safe on any codepage)
rem  Starts:
rem    - Next.js dashboard :3000 + WebSocket hub :3001  (npm run dev)
rem    - MediaMTX video bridge :8554/:8889/:9997  (needed for video view
rem      and the local camera test on the dashboard)
rem ============================================================
cd /d "%~dp0"

rem -- check Node.js / npm (Bun is optional) --
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install Node.js 20+ and retry.
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm not found. Install Node.js/npm and retry.
  pause
  exit /b 1
)

rem -- check web ports 3000/3001 are free --
powershell -NoProfile -ExecutionPolicy Bypass -Command "if (Get-NetTCPConnection -LocalPort 3000,3001 -State Listen -ErrorAction SilentlyContinue) { exit 1 }"
if errorlevel 1 (
  echo [ERROR] Port 3000 or 3001 is already in use. Double-click stop.cmd first.
  pause
  exit /b 1
)

rem -- start dev server in its own window --
echo Starting ROSGO2Web dashboard ^(:3000^) + WS hub ^(:3001^) ...
start "ROSGO2Web dev" cmd /k "npm run dev"

rem -- locate mediamtx.exe: project root, then Desktop, then PATH --
set "MTX="
if exist "%~dp0mediamtx.exe" set "MTX=%~dp0mediamtx.exe"
if not defined MTX if exist "%USERPROFILE%\Desktop\mediamtx.exe" set "MTX=%USERPROFILE%\Desktop\mediamtx.exe"
if not defined MTX where mediamtx >nul 2>nul && set "MTX=mediamtx"

if not defined MTX (
  echo [WARN] mediamtx.exe not found - video view and local camera test will not work.
  echo        Download from https://github.com/bluenviron/mediamtx/releases
  echo        and put it in this folder or on the Desktop, then run start.cmd again.
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "if (Get-NetTCPConnection -LocalPort 8554 -State Listen -ErrorAction SilentlyContinue) { exit 1 }"
  if errorlevel 1 (
    echo MediaMTX is already running - skipping.
  ) else (
    echo Starting MediaMTX video bridge ^(RTSP :8554 / WHEP :8889^) ...
    start "ROSGO2Web MediaMTX" cmd /k "%MTX% mediamtx.yml"
  )
)

rem -- open browser after a short wait --
timeout /t 3 /nobreak >nul
start http://127.0.0.1:3000
echo.
echo Dev server is running in separate windows.
echo To stop everything, double-click stop.cmd.
pause
