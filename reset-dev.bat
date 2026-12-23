@echo off
setlocal EnableDelayedExpansion
rem Owners Diary - Reset Local Development Environment

if /i "%NODE_ENV%"=="production" (
    echo [ERROR] Refusing to run reset-dev.bat when NODE_ENV=production!
    pause
    exit /b 1
)

pushd "%~dp0" || (echo [ERROR] Failed to change directory & pause & exit /b 1)

if exist ".env" (
    for /f "tokens=1* delims==" %%A in ('findstr /B "NODE_ENV=" .env 2^>nul') do set "ENV_NODE_ENV=%%~B"
    set "ENV_NODE_ENV=!ENV_NODE_ENV:"=!"
    if /i "!ENV_NODE_ENV!"=="production" (
        echo [ERROR] Refusing to run reset-dev.bat because .env has NODE_ENV=production!
        popd
        pause
        exit /b 1
    )
)

echo.
echo WARNING: This will stop Owners Diary, delete your LOCAL DEVELOPMENT database data,
echo remove .next build output, and re-seed from scratch.
set /p "CONFIRM=Type YES to confirm: "
if not "%CONFIRM%"=="YES" (
    echo Cancelled.
    popd
    pause
    exit /b 0
)

call stop.bat --no-pause

echo [INFO] Removing .next and .seeded...
if exist ".next" rmdir /s /q ".next"
if exist ".seeded" del /q ".seeded"

rem Remove Docker volume if Docker is available
where docker >nul 2>&1
if not errorlevel 1 (
    docker info >nul 2>&1
    if not errorlevel 1 (
        if exist "docker-compose.yml" (
            echo [INFO] Removing Docker database volume...
            docker compose down -v
        )
    )
)

rem If bundled PostgreSQL is used, drop and recreate owners_diary DB
set "PGSQL_DIR="
if exist "%LOCALAPPDATA%\OwnersDiary\pgsql\bin\postgres.exe" set "PGSQL_DIR=%LOCALAPPDATA%\OwnersDiary\pgsql"
if not defined PGSQL_DIR if exist ".tools\pgsql\bin\postgres.exe" set "PGSQL_DIR=.tools\pgsql"
if defined PGSQL_DIR (
    echo [INFO] Resetting bundled PostgreSQL database owners_diary...
    powershell -NoProfile -Command "Start-Process -FilePath (Resolve-Path '%PGSQL_DIR%\bin\postgres.exe') -ArgumentList '-D', (Resolve-Path '%PGSQL_DIR%\data') -WindowStyle Hidden"
    timeout /t 3 >nul
    set "PGPASSWORD=postgres"
    for /f "tokens=1* delims==" %%A in ('findstr /B "POSTGRES_PASSWORD=" .env 2^>nul') do set "ENV_PGPASS=%%~B"
    set "ENV_PGPASS=!ENV_PGPASS:"=!"
    if defined ENV_PGPASS set "PGPASSWORD=!ENV_PGPASS!"
    "%PGSQL_DIR%\bin\dropdb.exe" -h localhost -p 5432 -U postgres -w --if-exists owners_diary
    "%PGSQL_DIR%\bin\createdb.exe" -h localhost -p 5432 -U postgres -w -E UTF8 owners_diary
)

echo [INFO] Restarting clean via start.bat...
popd
call "%~dp0start.bat"
exit /b %errorlevel%
