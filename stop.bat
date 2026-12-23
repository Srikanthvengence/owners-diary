@echo off
setlocal EnableDelayedExpansion
rem Owners Diary - Stop Script

if not exist "%~dp0logs" md "%~dp0logs"
pushd "%~dp0" || (echo [ERROR] Failed to change directory & pause & exit /b 1)

echo [INFO] Stopping Owners Diary processes...

rem Stop Node processes running from this folder or listening on port 3000
powershell -NoProfile -Command ^
  "$conns = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; " ^
  "foreach ($c in $conns) { " ^
  "  $p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $c.OwningProcess) -ErrorAction SilentlyContinue; " ^
  "  if ($p -and ($p.CommandLine -match 'owners-diary' -or $p.CommandLine -match 'next')) { " ^
  "    Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue; " ^
  "    Write-Host ('Stopped Node PID ' + $c.OwningProcess) " ^
  "  } " ^
  "}; " ^
  "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" -ErrorAction SilentlyContinue | ForEach-Object { " ^
  "  if ($_.CommandLine -match 'owners-diary') { " ^
  "    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; " ^
  "    Write-Host ('Stopped Owners Diary Node PID ' + $_.ProcessId) " ^
  "  } " ^
  "}"

rem Stop Docker if running
where docker >nul 2>&1
if not errorlevel 1 (
    docker info >nul 2>&1
    if not errorlevel 1 (
        if exist "docker-compose.yml" (
            echo [INFO] Stopping Docker containers...
            docker compose stop
        )
    )
)

rem Stop bundled PostgreSQL if running
set "PGSQL_DIR="
if exist "%LOCALAPPDATA%\OwnersDiary\pgsql\bin\pg_ctl.exe" set "PGSQL_DIR=%LOCALAPPDATA%\OwnersDiary\pgsql"
if not defined PGSQL_DIR if exist ".tools\pgsql\bin\pg_ctl.exe" set "PGSQL_DIR=.tools\pgsql"
if defined PGSQL_DIR (
    "%PGSQL_DIR%\bin\pg_isready.exe" -d postgres -h localhost -p 5432 -U postgres >nul 2>&1
    if not errorlevel 1 (
        echo [INFO] Stopping bundled PostgreSQL...
        "%PGSQL_DIR%\bin\pg_ctl.exe" -D "%PGSQL_DIR%\data" stop -m fast >nul 2>&1
    )
)

popd
echo [INFO] Owners Diary stopped.
if /i not "%~1"=="--no-pause" pause
exit /b 0
