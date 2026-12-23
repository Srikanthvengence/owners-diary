$url = 'http://127.0.0.1:3000/api/health'
$c = New-Object Net.WebClient
for ($i = 0; $i -lt 60; $i++) {
  try {
    if ($c.DownloadString($url) -match '"ok":true') {
      Start-Process 'http://localhost:3000'
      exit 0
    }
  } catch {}
  Start-Sleep -Seconds 1
}
