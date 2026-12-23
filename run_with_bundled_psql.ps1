# Run Owners Diary using bundled PostgreSQL (no Docker, no system service)
# ------------------------------------------------------------
# Prerequisite: make sure the bundled PostgreSQL binaries are present at
# .tools\pgsql\bin (included in the repo). This script starts the server,
# waits until it is ready, then runs Prisma migrations, seeds demo data
# (once), and finally launches the Next.js dev server.
# ------------------------------------------------------------
# NOTE: Run this script in **Administrator** PowerShell.

$ErrorActionPreference = 'Stop'
function Write-Info($msg) { Write-Host "[INFO] $msg" -ForegroundColor Cyan }
function Write-ErrorExit($msg) { Write-Host "[ERROR] $msg" -ForegroundColor Red; exit 1 }

# -----------------------------------------------------------------
# 1️⃣ Start bundled PostgreSQL as a background process
$pgExe = "C:\Users\DELL\Music\owners-diary\.tools\pgsql\bin\postgres.exe"
$pgData = "C:\Users\DELL\Music\owners-diary\.tools\pgsql\data"
if (-not (Test-Path $pgExe)) { Write-ErrorExit "Bundled postgres.exe not found at $pgExe" }
Write-Info "Starting bundled PostgreSQL..."
$pgProcess = Start-Process -FilePath $pgExe -ArgumentList "-D", $pgData -PassThru
# Give it a few seconds to initialise
Start-Sleep -Seconds 5
# -----------------------------------------------------------------
# 2️⃣ Wait until the server reports readiness (using bundled pg_isready)
$pgIsReady = "C:\Users\DELL\Music\owners-diary\.tools\pgsql\bin\pg_isready.exe"
if (-not (Test-Path $pgIsReady)) { Write-ErrorExit "pg_isready not found at $pgIsReady" }
$maxAttempts = 30
$attempt = 0
while ($attempt -lt $maxAttempts) {
    try {
        & $pgIsReady -d postgres -h localhost -p 5432 -U postgres > $null
        if ($LASTEXITCODE -eq 0) { break }
    } catch {}
    Start-Sleep -Seconds 2
    $attempt++
}
if ($attempt -eq $maxAttempts) { Write-ErrorExit "Bundled PostgreSQL did not become ready in time." }
Write-Info "Bundled PostgreSQL is up and ready."

# -----------------------------------------------------------------
# -----------------------------------------------------------------
# 3️⃣ Ensure psql (and now also node/npm) are on PATH
$psqlPath = "C:\Users\DELL\Music\owners-diary\.tools\pgsql\bin"
# -----------------------------------------------------------------
# 3️⃣ Ensure psql (and Node/npm) are on PATH
$psqlPath = "C:\Users\DELL\Music\owners-diary\.tools\pgsql\bin"
# Dynamically locate node.exe
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCmd) {
    $nodePath = Split-Path $nodeCmd.Source -Parent
    Write-Info "Found Node.js at $nodePath"
} else {
    # Fallback locations
    $candidates = @(
        "C:\Program Files\nodejs",
        "$env:USERPROFILE\AppData\Roaming\nvm\v20.15.0",
        "$env:USERPROFILE\AppData\Local\Programs\nodejs"
    )
    $nodePath = $candidates | Where-Object { Test-Path "$_\node.exe" } | Select-Object -First 1
    if ($nodePath) { Write-Info "Using fallback Node.js path $nodePath" }
}
if (-not ($env:Path -split ';' | Where-Object { $_ -eq $psqlPath })) {
    Write-Info "Adding bundled PostgreSQL binaries to PATH for this session."
    $env:Path = "$psqlPath;$env:Path"
}
if ($nodePath -and (Test-Path $nodePath)) {
    Write-Info "Adding Node.js to PATH for this session."
# After adding Node.js to PATH, define npm command variable
    $npmCmd = Join-Path $nodePath 'npm.cmd'
    if (-not (Test-Path $npmCmd)) { Write-ErrorExit "npm.cmd not found at $npmCmd" }
    Write-Info "npm command set to $npmCmd"

}
$env:PGPASSWORD = "postgres"


# -----------------------------------------------------------------
# 4️⃣ Create database if missing (using bundled psql)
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

# -----------------------------------------------------------------
# 5️⃣ Update .env DATABASE_URL (point to bundled DB)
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

# -----------------------------------------------------------------
# 6️⃣ Install npm dependencies (if needed)
if (-not (Test-Path 'node_modules')) {
    Write-Info "Running npm ci..."
    npm ci
}

# -----------------------------------------------------------------
# 7️⃣ Prisma generate & migrate
Write-Info "Running prisma generate..."
npm run prisma:generate
Write-Info "Running prisma db push..."
npm exec -- prisma db push

# -----------------------------------------------------------------
# 8️⃣ Seed demo data (once)
if (-not (Test-Path '.seeded')) {
    Write-Info "Seeding demo data..."
    npm exec -- prisma db seed
    if ($LASTEXITCODE -ne 0) { Write-ErrorExit "Seeding failed." }
    "seeded" | Set-Content -Path '.seeded'
    # Show admin credentials if present in .env (fallback to defaults)
    $adminEmailMatch = Select-String -Path .env -Pattern '^ADMIN_EMAIL=' -SimpleMatch -ErrorAction SilentlyContinue
    $adminPwdMatch   = Select-String -Path .env -Pattern '^ADMIN_PASSWORD=' -SimpleMatch -ErrorAction SilentlyContinue
    $adminEmail = if ($adminEmailMatch) { $adminEmailMatch.Line.Split('=',2)[1] } else { 'admin@ownersdiary.in' }
    $adminPwd   = if ($adminPwdMatch)   { $adminPwdMatch.Line.Split('=',2)[1] } else { 'AdminPassword@1234' }
    Write-Host "`n=== ADMIN CREDENTIALS ==="
    Write-Host "Email: $adminEmail"
    Write-Host "Password: $adminPwd"
    Write-Host "=========================`n"
} else {
    Write-Info "Demo data already seeded – skipping."
}


# -----------------------------------------------------------------
# 9️⃣ Launch Next.js dev server (holds the console)
Write-Info "Starting Next.js dev server – open http://localhost:3000 in a browser."
$env:HOST = "0.0.0.0"
npm run dev
