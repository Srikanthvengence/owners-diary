# Run Owners Diary without Docker
# ------------------------------------------------------------
# This script ensures PostgreSQL is installed as a Windows service,
# starts it, creates the required database, runs Prisma migrations,
# seeds demo data (once), and finally launches the Next.js dev server.
# ------------------------------------------------------------
# NOTE: Run this script in **Administrator** PowerShell.

$ErrorActionPreference = 'Stop'

function Write-Info($msg) { Write-Host "[INFO] $msg" -ForegroundColor Cyan }
function Write-ErrorExit($msg) { Write-Host "[ERROR] $msg" -ForegroundColor Red; exit 1 }

# 1️⃣ Ensure PostgreSQL service exists (PostgreSQL 16)
$serviceName = 'postgresql-x64-16'
$service = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if (-not $service) {
    Write-Info "PostgreSQL service not found – installing PostgreSQL 16..."
    $installerUrl = 'https://get.enterprisedb.com/postgresql/postgresql-16.2-1-windows-x64.exe'
    $tempInstaller = "$env:TEMP\postgresql-16-installer-$([guid]::NewGuid()).exe"
    if (Test-Path $tempInstaller) { Remove-Item $tempInstaller -Force }
    Invoke-WebRequest -Uri $installerUrl -OutFile $tempInstaller -UseBasicParsing
    # Silent install with default superuser password 'postgres'
    & $tempInstaller --mode unattended --superpassword postgres --servicename $serviceName --install_runtimes 0
    if ($LASTEXITCODE -ne 0) { Write-ErrorExit "PostgreSQL installer failed (exit $LASTEXITCODE)" }
    Remove-Item $tempInstaller -Force
    Write-Info "PostgreSQL installed."
    $service = Get-Service -Name $serviceName -ErrorAction Stop
}

# 2️⃣ Start PostgreSQL service
if ($service.Status -ne 'Running') {
    Write-Info "Starting PostgreSQL service..."
    Start-Service -Name $serviceName
    # Wait until healthy (poll psql)
    $maxAttempts = 30
    $attempt = 0
    while ($attempt -lt $maxAttempts) {
        try {
            & "C:\Program Files\PostgreSQL\16\bin\pg_isready.exe" -d postgres -h localhost -p 5432 -U postgres > $null
            if ($LASTEXITCODE -eq 0) { break }
        } catch {}
        Start-Sleep -Seconds 2
        $attempt++
    }
    if ($attempt -eq $maxAttempts) { Write-ErrorExit "PostgreSQL did not become ready in time." }
    Write-Info "PostgreSQL service is running."
}

# 3️⃣ Ensure psql is on PATH
$psqlPath = 'C:\Program Files\PostgreSQL\16\bin'
if (-not ($env:Path -split ';' | Where-Object { $_ -eq $psqlPath })) {
    Write-Info "Adding psql to PATH for this session."
    $env:Path = "$psqlPath;$env:Path"
}

# 4️⃣ Create database if missing
$dbName = 'owners_diary'
$exists = & psql -U postgres -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$dbName';" 2>$null
if ($exists -ne '1') {
    Write-Info "Creating database '$dbName'..."
    & createdb -U postgres -E UTF8 $dbName
    if ($LASTEXITCODE -ne 0) { Write-ErrorExit "Failed to create database." }
    Write-Info "Database created."
} else {
    Write-Info "Database already exists – skipping creation."
}

# 5️⃣ Update .env DATABASE_URL if needed
$envFile = Join-Path (Get-Location) '.env'
if (-not (Test-Path $envFile)) { Write-ErrorExit ".env file not found in project root." }
$envContent = Get-Content $envFile
$newUrl = "postgresql://postgres:postgres@localhost:5432/$dbName"
if ($envContent -notmatch '^DATABASE_URL=') {
    Add-Content -Path $envFile -Value "DATABASE_URL=$newUrl"
    Write-Info "Added DATABASE_URL to .env"
} else {
    $updated = $envContent -replace '^DATABASE_URL=.*', "DATABASE_URL=$newUrl"
    Set-Content -Path $envFile -Value $updated
    Write-Info "Updated DATABASE_URL in .env"
}

# 6️⃣ Install npm dependencies (ci)
if (-not (Test-Path 'node_modules')) {
    Write-Info "Running npm ci..."
    npm ci
}

# 7️⃣ Prisma generate & migrate
Write-Info "Running prisma generate..."
npx prisma generate
Write-Info "Running prisma migrate deploy..."
npx prisma migrate deploy

# 8️⃣ Seed demo data (once)
if (-not (Test-Path '.seeded')) {
    Write-Info "Seeding demo data..."
    npx prisma db seed
    if ($LASTEXITCODE -ne 0) { Write-ErrorExit "Seeding failed." }
    "seeded" | Set-Content -Path '.seeded'
    # Show admin credentials from .env if present
    $adminEmail = (Select-String -Path .env -Pattern '^ADMIN_EMAIL=' -SimpleMatch).Line.Split('=',2)[1]
    $adminPwd   = (Select-String -Path .env -Pattern '^ADMIN_PASSWORD=' -SimpleMatch).Line.Split('=',2)[1]
    Write-Host "`n=== ADMIN CREDENTIALS ==="
    Write-Host "Email: $adminEmail"
    Write-Host "Password: $adminPwd"
    Write-Host "=========================`n"
} else {
    Write-Info "Demo data already seeded – skipping."
}

# 9️⃣ Launch Next.js dev server (this will hold the console)
Write-Info "Starting Next.js dev server – open http://localhost:3000 in a browser."
npm run dev
