param(
  [string]$HermesWebhookPath = (Join-Path $env:LOCALAPPDATA "hermes\hermes-agent\gateway\platforms\webhook.py")
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $HermesWebhookPath)) {
  throw "Hermes webhook.py not found: $HermesWebhookPath"
}

$backup = "$HermesWebhookPath.bak-$(Get-Date -Format yyyyMMddHHmmss)"
Copy-Item -LiteralPath $HermesWebhookPath -Destination $backup

$text = Get-Content -LiteralPath $HermesWebhookPath -Raw
if ($text.Contains("def _deliver_http_callback")) {
  Write-Host "already patched"
  Write-Host "backup $backup"
  exit 0
}

$newline = [Environment]::NewLine
$text = $text.Replace(
  "import time$newline",
  "import time$newline" + "from urllib.parse import urlparse$newline"
)

$oldBranch = @"
        if deliver_type == "github_comment":
            return await self._deliver_github_comment(content, delivery)

        # Cross-platform delivery
"@

$newBranch = @"
        if deliver_type in {"webhook", "http", "http_callback"}:
            return await self._deliver_http_callback(content, delivery, chat_id)

        if deliver_type == "github_comment":
            return await self._deliver_github_comment(content, delivery)

        # Cross-platform delivery
"@

if (-not $text.Contains($oldBranch)) {
  throw "send branch anchor not found"
}
$text = $text.Replace($oldBranch, $newBranch)

$methodAnchor = "    def _prune_delivery_info(self, now: float) -> None:"
if (-not $text.Contains($methodAnchor)) {
  throw "method anchor not found"
}

$method = @"
    async def _deliver_http_callback(
        self, content: str, delivery: dict, chat_id: str
    ) -> SendResult:
        """POST a webhook route response to an HTTP callback URL.

        Compatibility target for local bridge bots that subscribe with
        --deliver webhook --deliver-chat-id http://host/path.
        """
        extra = delivery.get("deliver_extra") or {}
        target_url = extra.get("chat_id") or extra.get("url") or extra.get("callback_url")
        if not target_url:
            return SendResult(success=False, error="webhook deliver requires deliver_chat_id URL")

        parsed = urlparse(str(target_url))
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            return SendResult(success=False, error=f"invalid webhook callback URL: {target_url}")

        delivery_id = str(chat_id).split(":")[-1]
        payload = {
            "correlationId": delivery_id,
            "reply": content,
            "chat_id": chat_id,
            "delivery": delivery.get("deliver"),
        }

        try:
            import aiohttp

            timeout = aiohttp.ClientTimeout(total=30)
            async with aiohttp.ClientSession(timeout=timeout) as session:
                async with session.post(str(target_url), json=payload) as resp:
                    body = await resp.text()
                    if 200 <= resp.status < 300:
                        logger.info(
                            "[webhook] HTTP callback delivered to %s status=%s",
                            target_url,
                            resp.status,
                        )
                        return SendResult(success=True)
                    logger.warning(
                        "[webhook] HTTP callback failed url=%s status=%s body=%s",
                        target_url,
                        resp.status,
                        body[:300],
                    )
                    return SendResult(success=False, error=f"HTTP callback status={resp.status}")
        except Exception as exc:
            logger.warning("[webhook] HTTP callback error url=%s error=%s", target_url, exc)
            return SendResult(success=False, error=str(exc))


"@

$text = $text.Replace($methodAnchor, $method + $methodAnchor)
Set-Content -LiteralPath $HermesWebhookPath -Value $text -Encoding UTF8

Write-Host "patched $HermesWebhookPath"
Write-Host "backup $backup"
