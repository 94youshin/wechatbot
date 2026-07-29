param(
  [string]$HermesWebhookPath = (Join-Path $env:LOCALAPPDATA "hermes\hermes-agent\gateway\platforms\webhook.py")
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $HermesWebhookPath)) {
  throw "Hermes webhook.py not found: $HermesWebhookPath"
}

$backup = "$HermesWebhookPath.direct-bak-$(Get-Date -Format yyyyMMddHHmmss)"
Copy-Item -LiteralPath $HermesWebhookPath -Destination $backup

$text = Get-Content -LiteralPath $HermesWebhookPath -Raw
if ($text.Contains("direct-deliver-webhook-compat")) {
  Write-Host "direct branch already patched"
  Write-Host "backup $backup"
  exit 0
}

$old = @"
        if deliver_type == "github_comment":
            return await self._deliver_github_comment(content, delivery)

        # Fall through to the cross-platform dispatcher
"@

$new = @"
        if deliver_type in {"webhook", "http", "http_callback"}:
            # direct-deliver-webhook-compat
            return await self._deliver_http_callback(content, delivery, "webhook:direct:direct")

        if deliver_type == "github_comment":
            return await self._deliver_github_comment(content, delivery)

        # Fall through to the cross-platform dispatcher
"@

if (-not $text.Contains($old)) {
  throw "direct branch anchor not found"
}

$text = $text.Replace($old, $new)
Set-Content -LiteralPath $HermesWebhookPath -Value $text -Encoding UTF8

Write-Host "patched direct deliver branch"
Write-Host "backup $backup"
