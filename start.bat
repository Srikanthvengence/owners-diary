@echo off
setlocal EnableDelayedExpansion
rem Owners Diary - Bulletproof One-Click Startup
rem Usage: start.bat [dev|rebuild] [--no-browser] [--no-pause]

if not exist "%~dp0logs" md "%~dp0logs"
pushd "%~dp0" || (echo [ERROR] Failed to change directory to %~dp0 & pause & exit /b 1)

set "MODE=prod"
set "NEED_REBUILD=0"
set "NO_BROWSER=0"
set "NO_PAUSE=0"

for %%A in (%*) do (
    if /i "%%~A"=="dev" set "MODE=dev"
    if /i "%%~A"=="rebuild" set "NEED_REBUILD=1"
    if /i "%%~A"=="--no-browser" set "NO_BROWSER=1"
    if /i "%%~A"=="--no-pause" set "NO_PAUSE=1"
)

call :log "=== Owners Diary Startup (mode=%MODE%) ==="

rem ----- 1. Check Node.js v20+ -----------------------------------------------
where node >nul 2>&1
if errorlevel 1 (
    call :fail "Node.js check" "Node.js is not installed or not in PATH." "Install Node.js v20 or newer from https://nodejs.org and re-run start.bat."
    goto :abort
)
for /f "tokens=*" %%V in ('node -v') do set "NODE_VER=%%V"
set "NODE_VER=!NODE_VER:~1!"
for /f "tokens=1 delims=." %%M in ("!NODE_VER!") do set "NODE_MAJOR=%%M"
if !NODE_MAJOR! LSS 20 (
    call :fail "Node.js check" "Detected Node.js v!NODE_VER!, which is older than v20." "Upgrade Node.js to v20+ and re-run start.bat."
    goto :abort
)
call :log "Node.js v!NODE_VER! OK"

rem ----- 2. Check Port 3000 --------------------------------------------------
call :log "Checking port 3000..."
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\check-port3000.ps1"
if errorlevel 2 (
    set "STOP_OTHER=N"
    if "!NO_PAUSE!"=="0" (
        set /p "STOP_OTHER=Port 3000 is used by another program listed above. Stop it and continue? (Y/N): "
    )
    if /i "!STOP_OTHER!"=="Y" (
        powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"
    ) else (
        call :fail "Port 3000 check" "Port 3000 is busy with another program." "Close that program or run stop.bat, then re-run start.bat."
        goto :abort
    )
)

rem ----- 3. Ensure .env exists with stable secrets (never overwrite) ---------
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\ensure-env.ps1"
if errorlevel 1 (
    call :fail ".env setup" ".env and .env.example are both missing or unreadable." "Restore .env.example or create .env and re-run start.bat."
    goto :abort
)

rem ----- 4. Start PostgreSQL (Docker or Bundled .tools\pgsql) ----------------
set "DB_READY=0"
where docker >nul 2>&1
if errorlevel 1 goto :trybundled

docker info >nul 2>&1
if errorlevel 1 goto :trybundled

call :log "Starting PostgreSQL via Docker Compose..."
docker compose up -d db
if errorlevel 1 (
    call :fail "Docker database startup" "docker compose up -d db failed." "Ensure Docker Desktop is healthy and port 5432 is free."
    goto :abort
)
set /a waitSec=0
:waitdockerdb
if !waitSec! geq 60 (
    call :fail "Docker database health" "PostgreSQL container did not become healthy within 60s." "Run diagnose.bat or check docker logs owners_diary_db."
    goto :abort
)
for /f "tokens=*" %%S in ('docker inspect -f "{{.State.Health.Status}}" owners_diary_db 2^>nul') do set "status=%%S"
if "!status!"=="healthy" (
    call :log "Docker PostgreSQL is healthy."
    set "DB_READY=1"
    goto :afterdb
)
timeout /t 2 >nul
set /a waitSec+=2
goto :waitdockerdb

:trybundled
set "PGSQL_DIR="
if exist "%LOCALAPPDATA%\OwnersDiary\pgsql\bin\postgres.exe" set "PGSQL_DIR=%LOCALAPPDATA%\OwnersDiary\pgsql"
if not defined PGSQL_DIR if exist ".tools\pgsql\bin\postgres.exe" set "PGSQL_DIR=.tools\pgsql"
if not defined PGSQL_DIR (
    call :fail "Database startup" "Neither Docker Desktop nor bundled PostgreSQL (%LOCALAPPDATA%\OwnersDiary\pgsql) was found/running." "Start Docker Desktop and re-run start.bat."
    goto :abort
)

call :log "Docker not active; using bundled PostgreSQL (%PGSQL_DIR%)..."
"%PGSQL_DIR%\bin\pg_isready.exe" -d postgres -h localhost -p 5432 -U postgres >nul 2>&1
if errorlevel 1 (
    call :log "Starting bundled PostgreSQL..."
    powershell -NoProfile -Command "Start-Process -FilePath (Resolve-Path '%PGSQL_DIR%\bin\postgres.exe') -ArgumentList '-D', (Resolve-Path '%PGSQL_DIR%\data') -WindowStyle Hidden"
    set /a pgWait=0
    :waitbundledpg
    if !pgWait! geq 40 (
        call :fail "Bundled PostgreSQL" "Bundled PostgreSQL did not become ready on port 5432." "Check logs or if another PostgreSQL is blocking port 5432."
        goto :abort
    )
    "%PGSQL_DIR%\bin\pg_isready.exe" -d postgres -h localhost -p 5432 -U postgres >nul 2>&1
    if errorlevel 1 (
        timeout /t 2 >nul
        set /a pgWait+=2
        goto :waitbundledpg
    )
)
call :log "Bundled PostgreSQL is ready on port 5432."
set "PGPASSWORD=postgres"
for /f "tokens=1* delims==" %%A in ('findstr /B "POSTGRES_PASSWORD=" .env 2^>nul') do set "ENV_PGPASS=%%~B"
set "ENV_PGPASS=!ENV_PGPASS:"=!"
if defined ENV_PGPASS set "PGPASSWORD=!ENV_PGPASS!"
"%PGSQL_DIR%\bin\psql.exe" -h localhost -p 5432 -U postgres -d owners_diary -w -c "SELECT 1;" >nul 2>&1
if errorlevel 1 (
    "%PGSQL_DIR%\bin\psql.exe" -h localhost -p 5432 -U postgres -d postgres -w -c "SELECT 1;" >nul 2>&1
    if errorlevel 1 (
        call :fail "Database authentication" "Could not connect to PostgreSQL (password mismatch with existing local database)." "If this is a local dev database with an old password, run reset-dev.bat (or restore matching POSTGRES_PASSWORD in .env)."
        goto :abort
    )
    call :log "Creating database owners_diary..."
    "%PGSQL_DIR%\bin\createdb.exe" -h localhost -p 5432 -U postgres -w -E UTF8 owners_diary
    if errorlevel 1 (
        call :fail "Database creation" "Could not create owners_diary database." "Verify bundled PostgreSQL permissions."
        goto :abort
    )
)
set "DB_READY=1"

:afterdb

rem ----- 5. Install npm dependencies if missing ------------------------------
if not exist "node_modules" (
    call :log "Installing dependencies..."
    call npm ci
    if errorlevel 1 (
        call :fail "npm ci" "Failed to install Node.js dependencies." "Check internet connectivity and re-run start.bat."
        goto :abort
    )
) else (
    call :log "node_modules present - skipping npm ci."
)

rem ----- 6. Prisma generate & migrate deploy ---------------------------------
call :log "Running prisma generate..."
call npx prisma generate
if errorlevel 1 (
    call :fail "Prisma generate" "npx prisma generate failed." "Check prisma\schema.prisma and Node.js permissions."
    goto :abort
)

call :log "Running prisma migrate deploy..."
call npx prisma migrate deploy
if errorlevel 1 (
    call :fail "Prisma migrate deploy" "Database schema or password does not match migrations (mode=!MODE!)." "Run diagnose.bat to inspect, or run reset-dev.bat if you want to recreate your local dev database."
    goto :abort
)

rem ----- 7. Seed demo data (first run only) ----------------------------------
if not exist ".seeded" (
    call :log "Seeding demo data..."
    call npx prisma db seed
    if errorlevel 1 (
        call :fail "Database seed" "npx prisma db seed failed." "Check database connection and logs\start.log."
        goto :abort
    )
    echo seeded> .seeded
    call :log "Seed completed."
) else (
    call :log "Database already seeded."
)

rem ----- 8. Build (prod mode) ------------------------------------------------
if "!MODE!"=="prod" (
    if not exist ".next\BUILD_ID" set "NEED_REBUILD=1"
    if "!NEED_REBUILD!"=="1" (
        call :log "Building production bundle..."
        call npm run build
        if errorlevel 1 (
            call :fail "Production build" "npm run build failed." "Run diagnose.bat or check the build error above."
            goto :abort
        )
    ) else (
        call :log "Production build .next present - skipping rebuild."
    )
)

rem ----- 9. Optional Telegram Bot (only if non-placeholder token) ------------
for /f "tokens=1* delims==" %%A in ('findstr /B "TELEGRAM_BOT_TOKEN=" .env 2^>nul') do set "BOT_TOKEN=%%~B"
set "BOT_TOKEN=!BOT_TOKEN:"=!"
if defined BOT_TOKEN (
    if not "!BOT_TOKEN!"=="" (
        if exist "scripts\telegram-bot.ts" (
            call :log "Starting Telegram bot..."
            start "Owners Diary Telegram Bot" cmd /c "npx tsx scripts/telegram-bot.ts"
        )
    )
)

rem ----- 10. Open browser once healthy & run server in this window -----------
if "!NO_BROWSER!"=="0" (
    call :log "Will open http://localhost:3000 automatically once ready..."
    start "" /min powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\open-when-ready.ps1"
)

if "!NO_PAUSE!"=="1" (
    set "NODE_OPTIONS=--max-http-header-size=131072"
    if "!MODE!"=="dev" (
        start "Owners Diary Dev" cmd /c "npx next dev -H 0.0.0.0 -p 3000"
    ) else (
        start "Owners Diary Prod" cmd /c "npx next start -H 0.0.0.0 -p 3000"
    )
    call :log "Waiting for http://localhost:3000/api/health..."
    powershell -NoProfile -Command "$max=90; $url='http://localhost:3000/api/health'; $c=New-Object Net.WebClient; for($i=0; $i -lt $max; $i+=2) { try { $resp = $c.DownloadString($url); if ($resp -match '\"ok\":true') { exit 0 } } catch {}; Start-Sleep -Seconds 2 }; exit 1"
    if errorlevel 1 (
        call :fail "Health check" "Server did not respond on http://localhost:3000/api/health within 90s." "Run diagnose.bat and check logs\app.log."
        goto :abort
    )
    call :log "Server is healthy at http://localhost:3000"
    popd
    exit /b 0
)

echo.
echo ============================================================================
echo  Owners Diary is starting at http://localhost:3000
echo  Keep this window open while using the app. Press Ctrl+C to stop.
echo ============================================================================
echo.
set "NODE_OPTIONS=--max-http-header-size=131072"
if "!MODE!"=="dev" (
    call :log "Running Next.js dev server in foreground..."
    call npx next dev -H 0.0.0.0 -p 3000
) else (
    call :log "Running Next.js production server in foreground..."
    call npx next start -H 0.0.0.0 -p 3000
)
if errorlevel 1 (
    call :fail "Web server" "The Next.js server stopped unexpectedly." "Run diagnose.bat and check logs\app.log."
    goto :abort
)

popd
exit /b 0

:log
echo %TIME% ^| %~1 >> "%~dp0logs\start.log"
echo %TIME% ^| %~1
goto :eof

:fail
echo.
echo [FAILED STEP] %~1
echo [CAUSE]       %~2
echo [FIX]         %~3
echo %TIME% ^| [FAILED] %~1 - %~2 >> "%~dp0logs\start.log"
goto :eof

:abort
popd
if "!NO_PAUSE!"=="0" pause
exit /b 1
