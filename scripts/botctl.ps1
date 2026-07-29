param(
  [Parameter(Position = 0)]
  [ValidateSet('start', 'stop', 'restart', 'status', 'logs', 'reset-login', 'run-service')]
  [string] $Command = 'status',

  [Parameter(Position = 1)]
  [int] $Lines = 120
)

$ErrorActionPreference = 'Stop'

$AppName = 'wechat-hermes-bot'
$RootDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$RunDir = Join-Path $RootDir 'run'
$LogDir = Join-Path $RootDir 'logs'
$PidFile = Join-Path $RunDir "$AppName.pid"
$LogFile = Join-Path $LogDir "$AppName.log"
$ErrorLogFile = Join-Path $LogDir "$AppName.err.log"
$MemoryCardFile = Join-Path $RootDir "$AppName.memory-card.json"
$LoginRetryFile = Join-Path $RootDir "$AppName.login-retry-state.json"
$CallbackPort = 9445

function Ensure-Directories {
  New-Item -ItemType Directory -Force -Path $RunDir, $LogDir | Out-Null
}

function Resolve-Executable {
  param(
    [string] $EnvName,
    [string] $CommandName
  )

  $fromEnv = [Environment]::GetEnvironmentVariable($EnvName)
  if ($fromEnv -and (Test-Path -LiteralPath $fromEnv)) {
    return $fromEnv
  }

  $command = Get-Command $CommandName -ErrorAction SilentlyContinue
  if ($command) {
    return $command.Source
  }

  return $null
}

function Get-NodePath {
  $node = Resolve-Executable -EnvName 'WECHATBOT_NODE' -CommandName 'node'
  if (-not $node) {
    throw 'Node.js not found. Install Node.js or set WECHATBOT_NODE to node.exe.'
  }
  return $node
}

function Get-NpmPath {
  return Resolve-Executable -EnvName 'WECHATBOT_NPM' -CommandName 'npm'
}

function Test-ProcessIdRunning {
  param([int] $ProcessId)
  return $null -ne (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)
}

function Get-ManagedPid {
  if (-not (Test-Path -LiteralPath $PidFile)) {
    return $null
  }

  $value = (Get-Content -LiteralPath $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
  if ($value -match '^\d+$') {
    return [int] $value
  }

  return $null
}

function Get-CallbackPortOwners {
  Get-NetTCPConnection -State Listen -LocalPort $CallbackPort -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique
}

function Test-BotRunning {
  $managedProcessId = Get-ManagedPid
  if ($managedProcessId -and (Test-ProcessIdRunning $managedProcessId)) {
    return $true
  }

  return $null -ne (Get-CallbackPortOwners | Select-Object -First 1)
}

function Ensure-Dependencies {
  $requiredPackages = @('file-box', 'wechaty')
  $missing = @()

  foreach ($package in $requiredPackages) {
    if (-not (Test-Path -LiteralPath (Join-Path $RootDir "node_modules\$package"))) {
      $missing += $package
    }
  }

  if ($missing.Count -eq 0) {
    return
  }

  $npm = Get-NpmPath
  if (-not $npm) {
    throw "Missing node_modules packages: $($missing -join ', '), and npm was not found."
  }

  Write-Host "[INFO] node_modules incomplete, running npm install..."
  Push-Location $RootDir
  try {
    & $npm install
    if ($LASTEXITCODE -ne 0) {
      throw "npm install failed with exit code $LASTEXITCODE"
    }
  } finally {
    Pop-Location
  }
}

function Show-Status {
  $managedPid = Get-ManagedPid
  $owners = @(Get-CallbackPortOwners)

  if ($managedPid -and (Test-ProcessIdRunning $managedPid)) {
    Write-Host "[OK] $AppName controller is running"
    Write-Host "PID: $managedPid"
  } else {
    Write-Host "[WARN] $AppName controller is not running"
    if (Test-Path -LiteralPath $PidFile) {
      Write-Host "Stale PID file: $PidFile"
    }
  }

  if ($owners.Count -gt 0) {
    Write-Host "[OK] Callback port $CallbackPort is listening. Owner PID(s): $($owners -join ', ')"
  } else {
    Write-Host "[WARN] Callback port $CallbackPort is not listening"
  }

  Write-Host "Log: $LogFile"
}

function Stop-ProcessTree {
  param([int] $ProcessId)

  if (-not (Test-ProcessIdRunning $ProcessId)) {
    return
  }

  $taskkill = Get-Command taskkill.exe -ErrorAction SilentlyContinue
  if ($taskkill) {
    & taskkill.exe /PID $ProcessId /T /F | Out-Host
    return
  }

  Stop-Process -Id $ProcessId -Force
}

function Stop-Bot {
  $pids = @()
  $managedPid = Get-ManagedPid
  if ($managedPid) {
    $pids += $managedPid
  }
  $pids += @(Get-CallbackPortOwners)
  $pids = $pids | Where-Object { $_ } | Select-Object -Unique

  if ($pids.Count -eq 0) {
    Write-Host "[WARN] $AppName is not running"
    Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
    return
  }

  foreach ($processIdValue in $pids) {
    Write-Host "[INFO] Stopping $AppName PID: $processIdValue"
    Stop-ProcessTree -ProcessId $processIdValue
  }

  Start-Sleep -Seconds 1
  Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
  Write-Host "[OK] $AppName stopped"
}

function Start-Bot {
  Ensure-Directories

  if (Test-BotRunning) {
    Show-Status
    return
  }

  Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
  Ensure-Dependencies

  $powershell = (Get-Command powershell.exe -ErrorAction Stop).Source
  $arguments = @(
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', "`"$PSCommandPath`"",
    'run-service'
  )

  Write-Host "[INFO] Starting $AppName..."
  $process = Start-Process `
    -FilePath $powershell `
    -ArgumentList $arguments `
    -WorkingDirectory $RootDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $LogFile `
    -RedirectStandardError $ErrorLogFile `
    -PassThru

  Set-Content -LiteralPath $PidFile -Value $process.Id -Encoding ascii
  Start-Sleep -Seconds 1
  Show-Status
}

function Restart-Bot {
  Stop-Bot
  Start-Bot
}

function Reset-Login {
  Stop-Bot

  if (Test-Path -LiteralPath $MemoryCardFile) {
    $timestamp = Get-Date -Format 'yyyyMMddHHmmss'
    $backupFile = "$MemoryCardFile.invalid-$timestamp"
    Move-Item -LiteralPath $MemoryCardFile -Destination $backupFile -Force
    Write-Host "[OK] Moved WeChat login state to: $backupFile"
  } else {
    Write-Host "[INFO] WeChat login state not found: $MemoryCardFile"
  }

  Remove-Item -LiteralPath $LoginRetryFile -Force -ErrorAction SilentlyContinue
  Start-Bot
}

function Show-Logs {
  param([int] $TailLines)

  if (-not (Test-Path -LiteralPath $LogFile)) {
    Write-Host "[WARN] Log file not found: $LogFile"
    return
  }

  Get-Content -LiteralPath $LogFile -Tail $TailLines -Wait
}

function Should-RestartForExit {
  param([int] $ExitCode)

  $value = [Environment]::GetEnvironmentVariable('RESTART_ON_WECHAT_HEALTH_EXIT')
  if (-not $value) {
    $value = 'true'
  }

  return @('20', '21', '22') -contains ([string] $ExitCode) -and $value.ToLowerInvariant() -eq 'true'
}

function Run-Service {
  Ensure-Directories
  $node = Get-NodePath

  Push-Location $RootDir
  try {
    while ($true) {
      & $node 'src/index.js'
      $exitCode = if ($null -eq $LASTEXITCODE) { 0 } else { $LASTEXITCODE }

      if (-not (Should-RestartForExit -ExitCode $exitCode)) {
        exit $exitCode
      }

      switch ($exitCode) {
        20 { Write-Host '[WARN] WeChat login state check failed. Restarting in 5 seconds to reuse existing login state...' }
        21 { Write-Host '[WARN] WeChat heartbeat is stale. Restarting in 5 seconds...' }
        22 { Write-Host '[WARN] WeChat logout detected. Restarting in 5 seconds...' }
      }

      Start-Sleep -Seconds 5
    }
  } finally {
    Pop-Location
  }
}

Ensure-Directories

switch ($Command) {
  'start' { Start-Bot }
  'stop' { Stop-Bot }
  'restart' { Restart-Bot }
  'status' { Show-Status }
  'logs' { Show-Logs -TailLines $Lines }
  'reset-login' { Reset-Login }
  'run-service' { Run-Service }
}
