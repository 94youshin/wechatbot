param(
  [string]$HermesWebhookPath = (Join-Path $env:LOCALAPPDATA "hermes\hermes-agent\gateway\platforms\webhook.py")
)

$ErrorActionPreference = "Stop"

$backup = "$HermesWebhookPath.import-bak-$(Get-Date -Format yyyyMMddHHmmss)"
Copy-Item -LiteralPath $HermesWebhookPath -Destination $backup

$text = Get-Content -LiteralPath $HermesWebhookPath -Raw
if ($text -notmatch "from urllib\.parse import urlparse") {
  $text = $text -replace "import time\r?\n", "import time`r`nfrom urllib.parse import urlparse`r`n"
  Set-Content -LiteralPath $HermesWebhookPath -Value $text -Encoding UTF8
  Write-Host "added urlparse import"
} else {
  Write-Host "urlparse import already present"
}

Write-Host "backup $backup"
