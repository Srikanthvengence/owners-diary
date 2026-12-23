@echo off
setlocal EnableDelayedExpansion
rem Owners Diary - Plain-English Health & Diagnostics Report

if not exist "%~dp0logs" md "%~dp0logs"
pushd "%~dp0" || (echo [ERROR] Failed to change directory & pause & exit /b 1)

set "OUT=logs\diagnose.txt"
echo Owners Diary Diagnostics Report (%DATE% %TIME%) > "%OUT%"
echo ============================================================ >> "%OUT%"

echo.
echo === OWNERS DIARY DIAGNOSTICS ===

rem 1. Node.js
where node >nul 2>&1
if errorlevel 1 (
    echo [FAIL] Node.js: Not found in PATH
    echo [FAIL] Node.js: Not found in PATH >> "%OUT%"
) else (
    for /f "tokens=*" %%V in ('node -v') do set "NV=%%V"
    echo [OK]   Node.js: !NV!
    echo [OK]   Node.js: !NV! >> "%OUT%"
)

rem 2. Docker & Bundled Postgres
where docker >nul 2>&1
if errorlevel 1 (
    echo [INFO] Docker: Not installed - using bundled PostgreSQL if present
    echo [INFO] Docker: Not installed >> "%OUT%"
) else (
    docker info >nul 2>&1
    if errorlevel 1 (
        echo [WARN] Docker: Installed but not running
        echo [WARN] Docker: Installed but not running >> "%OUT%"
    ) else (
        echo [OK]   Docker: Running
        echo [OK]   Docker: Running >> "%OUT%"
        docker ps --filter "name=owners_diary" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" >> "%OUT%" 2>&1
    )
)

set "PGSQL_DIR="
if exist "%LOCALAPPDATA%\OwnersDiary\pgsql\bin\pg_isready.exe" set "PGSQL_DIR=%LOCALAPPDATA%\OwnersDiary\pgsql"
if not defined PGSQL_DIR if exist ".tools\pgsql\bin\pg_isready.exe" set "PGSQL_DIR=.tools\pgsql"
if defined PGSQL_DIR (
    "%PGSQL_DIR%\bin\pg_isready.exe" -d postgres -h localhost -p 5432 -U postgres >nul 2>&1
    if errorlevel 1 (
        echo [WARN] PostgreSQL on port 5432: Not responding
        echo [WARN] PostgreSQL on port 5432: Not responding >> "%OUT%"
    ) else (
        echo [OK]   PostgreSQL on port 5432: Accepting connections
        echo [OK]   PostgreSQL on port 5432: Accepting connections >> "%OUT%"
    )
)

rem 3. Ports 3000 and 5432
echo. >> "%OUT%"
echo --- Ports (3000 / 5432) --- >> "%OUT%"
powershell -NoProfile -Command "foreach ($port in 3000,5432) { $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue; if ($c) { foreach ($x in $c) { $p = Get-Process -Id $x.OwningProcess -ErrorAction SilentlyContinue; $msg = 'Port ' + $port + ': LISTENING (PID ' + $x.OwningProcess + ' - ' + $p.ProcessName + ')'; Write-Host $msg; Add-Content -Path '%OUT%' -Value $msg } } else { $msg = 'Port ' + $port + ': FREE'; Write-Host $msg; Add-Content -Path '%OUT%' -Value $msg } }"

rem 4. .env keys present (NO secret values)
echo. >> "%OUT%"
echo --- .env Keys Present (values hidden) --- >> "%OUT%"
if not exist ".env" (
    echo [FAIL] .env file missing
    echo [FAIL] .env file missing >> "%OUT%"
    goto :checkprisma
)
powershell -NoProfile -Command "Get-Content .env | Where-Object { $_ -match '^\s*[A-Za-z0-9_]+\s*=' } | ForEach-Object { $k = ($_ -split '=',2)[0].Trim(); $v = ($_ -split '=',2)[1].Trim().Trim('\"'); $st = if ($v) { 'SET' } else { 'EMPTY' }; Write-Output ($k + '=' + $st) }" >> "%OUT%"
echo [OK]   .env file found - keys recorded in %OUT%, values hidden

:checkprisma

rem 5. Prisma migration status
echo. >> "%OUT%"
echo --- Prisma Migration Status --- >> "%OUT%"
call npx prisma migrate status >> "%OUT%" 2>&1
if errorlevel 1 (
    echo [WARN] Prisma migrate status reported pending/drift - see %OUT%
) else (
    echo [OK]   Prisma migrations up to date
)

rem 6. Last 30 lines of logs/app.log
echo. >> "%OUT%"
echo --- Last 30 lines of logs\app.log --- >> "%OUT%"
if exist "logs\app.log" (
    powershell -NoProfile -Command "Get-Content logs\app.log -Tail 30" >> "%OUT%"
    echo [OK]   Included last 30 lines of logs\app.log
) else (
    echo No logs\app.log yet. >> "%OUT%"
    echo [INFO] logs\app.log does not exist yet.
)

echo.
echo Report saved to %CD%\%OUT%
popd
if /i not "%~1"=="--no-pause" pause
exit /b 0
