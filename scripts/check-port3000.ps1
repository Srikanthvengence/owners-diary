$ErrorActionPreference = 'SilentlyContinue'
$conns = Get-NetTCPConnection -LocalPort 3000 -State Listen
if (-not $conns) { exit 0 }

$killedOther = $false
foreach ($c in $conns) {
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)"
  $name = if ($p) { $p.Name } else { 'unknown' }
  $cmd = if ($p) { $p.CommandLine } else { '' }
  Write-Host "[PORT 3000 IN USE] PID=$($c.OwningProcess) Name=$name"
  if ($cmd -match 'owners-diary' -or $cmd -match 'next-server' -or $cmd -match 'next dev' -or $cmd -match 'next start') {
    Write-Host "Stopping previous Owners Diary process PID $($c.OwningProcess)..."
    Stop-Process -Id $c.OwningProcess -Force
  } else {
    Write-Host "Another application ($name, PID $($c.OwningProcess)) is using port 3000."
    $killedOther = $true
  }
}
if ($killedOther) { exit 2 }
exit 0
