@echo off
rem ============================================================
rem  ROSGO2Web dev stopper (ASCII only - cmd safe on any codepage)
rem  Kills:
rem    - 3000 (Next.js) / 3001 (WS hub)
rem    - 8554 / 8889 / 9997 (MediaMTX video bridge)
rem  then closes the leftover console windows.
rem ============================================================

rem -- kill web processes (Next + WS hub) --
powershell -NoProfile -ExecutionPolicy Bypass -Command "$pids = Get-NetTCPConnection -LocalPort 3000,3001 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; if ($pids) { Stop-Process -Id $pids -Force -ErrorAction SilentlyContinue; Write-Host ('Stopped web PID: ' + ($pids -join ', ')) } else { Write-Host 'Nothing on 3000/3001 - web already stopped' }"

rem -- kill MediaMTX --
powershell -NoProfile -ExecutionPolicy Bypass -Command "$pids = Get-NetTCPConnection -LocalPort 8554,8889,9997 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; if ($pids) { Stop-Process -Id $pids -Force -ErrorAction SilentlyContinue; Write-Host ('Stopped MediaMTX PID: ' + ($pids -join ', ')) } else { Write-Host 'Nothing on 8554/8889/9997 - MediaMTX already stopped' }"

rem -- close leftover console windows --
taskkill /FI "WINDOWTITLE eq ROSGO2Web dev*" /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq ROSGO2Web MediaMTX*" /F >nul 2>nul

echo.
echo Done. Double-click start.cmd to start again.
pause
