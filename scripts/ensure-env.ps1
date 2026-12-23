$ErrorActionPreference = 'Stop'
$envPath = Join-Path (Get-Location) '.env'
$freshEnv = $false
if (-not (Test-Path $envPath)) {
  if (Test-Path '.env.example') {
    Copy-Item '.env.example' $envPath
    $freshEnv = $true
    Write-Host '[INFO] Created .env from .env.example'
  } else {
    Write-Error '.env and .env.example are both missing.'
    exit 1
  }
}

$lines = @(Get-Content $envPath)
$map = @{}
foreach ($l in $lines) {
  if ($l -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$') {
    $map[$matches[1]] = $matches[2].Trim('"').Trim()
  }
}

$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
function New-Hex([int]$bytes) {
  $b = New-Object byte[] $bytes
  $rng.GetBytes($b)
  return ($b | ForEach-Object { $_.ToString('x2') }) -join ''
}

$changed = $false
if (-not $map['AUTH_SECRET'] -and -not $map['NEXTAUTH_SECRET']) {
  $sec = New-Hex 32
  $lines += "NEXTAUTH_SECRET=`"$sec`""
  $lines += "AUTH_SECRET=`"$sec`""
  $changed = $true
} elseif (-not $map['AUTH_SECRET'] -and $map['NEXTAUTH_SECRET']) {
  $lines += "AUTH_SECRET=`"$($map['NEXTAUTH_SECRET'])`""
  $changed = $true
} elseif ($map['AUTH_SECRET'] -and -not $map['NEXTAUTH_SECRET']) {
  $lines += "NEXTAUTH_SECRET=`"$($map['AUTH_SECRET'])`""
  $changed = $true
}

if (-not $map['AADHAAR_ENCRYPTION_KEY']) {
  $key = New-Hex 32
  $lines += "AADHAAR_ENCRYPTION_KEY=`"$key`""
  $changed = $true
}

if (-not $map['POSTGRES_PASSWORD']) {
  if ($freshEnv) {
    $pgPass = New-Hex 16
    $lines += "POSTGRES_PASSWORD=`"$pgPass`""
    $dbUrl = "postgresql://postgres:${pgPass}@localhost:5432/owners_diary?schema=public"
    $lines = $lines | ForEach-Object {
      if ($_ -match '^\s*DATABASE_URL\s*=') { "DATABASE_URL=`"$dbUrl`"" } else { $_ }
    }
    if (-not ($lines | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' })) {
      $lines += "DATABASE_URL=`"$dbUrl`""
    }
    $changed = $true
  } else {
    $lines += 'POSTGRES_PASSWORD="postgres"'
    $changed = $true
  }
}

if (-not $map['AUTH_TRUST_HOST']) {
  $lines += 'AUTH_TRUST_HOST="true"'
  $changed = $true
}

if (-not $map['NEXTAUTH_URL']) {
  $lines += 'NEXTAUTH_URL="http://localhost:3000"'
  $changed = $true
}

if (-not $map['AUTH_URL']) {
  $lines += 'AUTH_URL="http://localhost:3000"'
  $changed = $true
}

if ($changed) {
  Set-Content -Path $envPath -Value $lines -Encoding UTF8
  Write-Host '[INFO] Initialized missing .env secrets/defaults (existing values preserved).'
}
