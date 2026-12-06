<#
.SYNOPSIS
  Zero-leak, zero-CRLF secret provisioning script for Steve AI (Cloudflare Worker + Local Engine + Colab).

.DESCRIPTION
  - Prompts securely for a new steve_admin password (hidden SecureString input).
  - Computes PBKDF2-SHA256 hash in exact `hex_salt:100000:hex_hash` format compatible with backend/src/auth.ts.
  - Uploads secrets to Cloudflare Worker via `npx wrangler secret bulk` using a temporary UTF-8 no-BOM JSON file (eliminating Windows PowerShell `\r\n` pipe corruption).
  - Supports `-ResetPasswordOnly` to rotate ONLY `ADMIN_PASSWORD_HASH` without regenerating `JWT_SECRET`, `BRAIN_SYNC_KEY`, `ENGINE_SHARED_SECRET`, or overwriting `engine/.env`.
  - In full mode, also updates gitignored `engine/.env` and prints Colab sync secrets.
#>

[CmdletBinding()]
param(
  [switch]$DryRun,
  [switch]$ResetPasswordOnly,
  [string]$VerifyPasswordPlain = "",
  [string]$AdminUsername = "steve_admin",
  [string]$WorkerLoginUrl = "https://steve-ai-assistant.ahad35738.workers.dev/api/auth/login"
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$BackendDir = Join-Path $RepoRoot "backend"
$EngineDir = Join-Path $RepoRoot "engine"
$EngineEnvPath = Join-Path $EngineDir ".env"

function New-RandomHex {
  param([int]$ByteCount = 32)
  $bytes = New-Object byte[] $ByteCount
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($bytes)
  } finally {
    $rng.Dispose()
  }
  return ([System.BitConverter]::ToString($bytes) -replace "-", "").ToLowerInvariant()
}

function ConvertFrom-SecureStringPlain {
  param([System.Security.SecureString]$SecureValue)
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
  try {
    return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

function New-Pbkdf2Record {
  param(
    [string]$PlainPassword,
    [int]$Iterations = 100000
  )
  $saltHex = New-RandomHex -ByteCount 16
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCmd) {
    $payloadJson = (@{
      password = $PlainPassword
      saltHex = $saltHex
      iterations = $Iterations
    } | ConvertTo-Json -Compress)

    $jsOneLiner = "const f=require('fs'),c=require('crypto'),i=JSON.parse(f.readFileSync(0,'utf8'));const d=c.pbkdf2Sync(i.password,Buffer.from(i.saltHex,'hex'),i.iterations,32,'sha256');process.stdout.write(i.saltHex+':'+i.iterations+':'+d.toString('hex'))"
    $record = ($payloadJson | & $nodeCmd.Source -e $jsOneLiner)
    if ($LASTEXITCODE -ne 0 -or -not $record) {
      throw "Node PBKDF2-SHA256 generation failed."
    }
    return $record.Trim()
  }

  # Fallback for environments with .NET Framework 4.7.2+ without Node on PATH
  $saltBytes = New-Object byte[] 16
  for ($i = 0; $i -lt 16; $i++) {
    $saltBytes[$i] = [Convert]::ToByte($saltHex.Substring($i * 2, 2), 16)
  }
  $passBytes = [System.Text.Encoding]::UTF8.GetBytes($PlainPassword)
  $kdf = New-Object System.Security.Cryptography.Rfc2898DeriveBytes(
    $passBytes,
    $saltBytes,
    $Iterations,
    [System.Security.Cryptography.HashAlgorithmName]::SHA256
  )
  try {
    $hashBytes = $kdf.GetBytes(32)
    $hashHex = ([System.BitConverter]::ToString($hashBytes) -replace "-", "").ToLowerInvariant()
    return "${saltHex}:${Iterations}:${hashHex}"
  } finally {
    [Array]::Clear($passBytes, 0, $passBytes.Length)
    $kdf.Dispose()
  }
}

function Read-ValidatedAdminPassword {
  param([string]$UsernameLabel)
  $pw1Secure = Read-Host -Prompt "Enter new password for $UsernameLabel (minimum 8 chars)" -AsSecureString
  $pw2Secure = Read-Host -Prompt "Confirm new password for $UsernameLabel" -AsSecureString

  $pw1 = ConvertFrom-SecureStringPlain -SecureValue $pw1Secure
  $pw2 = ConvertFrom-SecureStringPlain -SecureValue $pw2Secure
  try {
    if (-not $pw1 -or $pw1.Length -lt 8) {
      throw "Admin password must be at least 8 characters long."
    }
    if ($pw1 -cne $pw2) {
      throw "Passwords do not match. Aborting without changes."
    }
    return $pw1
  } finally {
    $pw2 = $null
  }
}

function Invoke-WranglerSecretBulk {
  param(
    [hashtable]$SecretsMap,
    [string]$BackendPath
  )
  $cleanMap = @{}
  foreach ($entry in $SecretsMap.GetEnumerator()) {
    $cleanMap[$entry.Key] = ([string]$entry.Value).Trim()
  }

  $tempFile = Join-Path ([System.IO.Path]::GetTempPath()) ("steve-wrangler-secrets-" + [Guid]::NewGuid().ToString("N") + ".json")
  try {
    $json = $cleanMap | ConvertTo-Json -Compress
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($tempFile, $json, $utf8NoBom)

    Push-Location $BackendPath
    try {
      & npx wrangler secret bulk $tempFile
      if ($LASTEXITCODE -ne 0) {
        throw "wrangler secret bulk failed with exit code $LASTEXITCODE"
      }
    } finally {
      Pop-Location
    }
  } finally {
    Remove-Item -Path $tempFile -Force -ErrorAction SilentlyContinue
  }
}

function Test-LiveAdminLogin {
  param(
    [string]$LoginUrl,
    [string]$Username,
    [string]$PlainPassword
  )
  $loginBody = (@{
    username = $Username.Trim()
    password = $PlainPassword
  } | ConvertTo-Json -Compress)

  $maxAttempts = 4
  for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
    try {
      $resp = Invoke-WebRequest -UseBasicParsing -Uri $LoginUrl -Method Post -ContentType "application/json" -Body $loginBody -TimeoutSec 20
      if ($resp.StatusCode -eq 200) {
        $parsed = $resp.Content | ConvertFrom-Json
        if ($parsed -and $parsed.token) {
          return $true
        }
      }
    } catch {
      $statusCode = "unknown"
      try {
        if ($_.Exception.Response) {
          $statusCode = [string]([int]$_.Exception.Response.StatusCode)
        }
      } catch {}
      if ($attempt -eq $maxAttempts) {
        throw "Live login verification at $LoginUrl failed (HTTP $statusCode)."
      }
    }
    Start-Sleep -Seconds 2
  }
  return $false
}

if ($DryRun -and $VerifyPasswordPlain) {
  $testHash = New-Pbkdf2Record -PlainPassword $VerifyPasswordPlain
  Write-Output $testHash
  exit 0
}

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " Steve AI Zero-Leak Secret Provisioner" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

if ($DryRun) {
  $modeName = if ($ResetPasswordOnly) { "ResetPasswordOnly" } else { "FullProvisioning" }
  Write-Host "[DRY-RUN] Checking Wrangler JSON bulk payload and PBKDF2 format ($modeName) without modifying Cloudflare or engine/.env..." -ForegroundColor Yellow
  $sampleHash = New-Pbkdf2Record -PlainPassword ("dry_run_check_" + (New-RandomHex -ByteCount 8))
  $parts = $sampleHash.Split(":")
  if ($parts.Length -ne 3 -or $parts[0].Length -ne 32 -or $parts[1] -ne "100000" -or $parts[2].Length -ne 64 -or $sampleHash.Length -ne 104) {
    throw "PBKDF2 format check failed: $sampleHash"
  }
  $sampleJson = (@{ ADMIN_PASSWORD_HASH = $sampleHash } | ConvertTo-Json -Compress)
  if ($sampleJson.Contains("`r") -or $sampleJson.Contains("`n")) {
    throw "Serialized JSON secret payload contains unexpected newline bytes."
  }
  Write-Host "[DRY-RUN] PBKDF2-SHA256 hash format valid (104 chars) and zero-CRLF bulk JSON verified." -ForegroundColor Green
  exit 0
}

$plainPassword = Read-ValidatedAdminPassword -UsernameLabel $AdminUsername
try {
  $adminPasswordHash = New-Pbkdf2Record -PlainPassword $plainPassword

  if ($ResetPasswordOnly) {
    Write-Host ""
    Write-Host "[1/2] Uploading ONLY ADMIN_PASSWORD_HASH to Cloudflare Worker via zero-CRLF secret bulk..." -ForegroundColor Cyan
    Write-Host "      (Preserving JWT_SECRET, BRAIN_SYNC_KEY, ENGINE_SHARED_SECRET, and engine/.env)" -ForegroundColor Gray
    Invoke-WranglerSecretBulk -SecretsMap @{ ADMIN_PASSWORD_HASH = $adminPasswordHash } -BackendPath $BackendDir

    Write-Host ""
    Write-Host "[2/2] Verifying live login endpoint ($WorkerLoginUrl)..." -ForegroundColor Cyan
    $verified = Test-LiveAdminLogin -LoginUrl $WorkerLoginUrl -Username $AdminUsername -PlainPassword $plainPassword
    if (-not $verified) {
      throw "Live login verification did not return HTTP 200."
    }
    Write-Host "[OK] Live login returned HTTP 200 for '$AdminUsername'. Existing Brain 1/Brain 2 secrets preserved." -ForegroundColor Green
    exit 0
  }

  $jwtSecret = New-RandomHex -ByteCount 32
  $brainSyncKey = New-RandomHex -ByteCount 32
  $engineSharedSecret = New-RandomHex -ByteCount 32

  Write-Host ""
  Write-Host "[1/4] Provisioning Cloudflare Worker production secrets via zero-CRLF wrangler secret bulk..." -ForegroundColor Cyan
  Invoke-WranglerSecretBulk -SecretsMap @{
    ADMIN_PASSWORD_HASH = $adminPasswordHash
    JWT_SECRET = $jwtSecret
    BRAIN_SYNC_KEY = $brainSyncKey
    ENGINE_SHARED_SECRET = $engineSharedSecret
  } -BackendPath $BackendDir

  Write-Host ""
  Write-Host "[2/4] Updating gitignored $EngineEnvPath (preserving existing Ollama/Worker config)..." -ForegroundColor Cyan

  $orderedKeys = New-Object System.Collections.Generic.List[string]
  $envMap = @{}

  if (Test-Path $EngineEnvPath) {
    foreach ($rawLine in (Get-Content -Path $EngineEnvPath -Encoding UTF8)) {
      $line = $rawLine.Trim()
      if (-not $line -or $line.StartsWith("#") -or -not $line.Contains("=")) {
        continue
      }
      $eqIdx = $line.IndexOf("=")
      $k = $line.Substring(0, $eqIdx).Trim()
      $v = $line.Substring($eqIdx + 1).Trim()
      if ($k) {
        if (-not $envMap.ContainsKey($k)) { $orderedKeys.Add($k) }
        $envMap[$k] = $v
      }
    }
  }

  $defaults = @{
    "OLLAMA_BASE_URL" = "http://127.0.0.1:11434"
    "OLLAMA_MODELS" = "E:\Ollama\models"
    "LOCAL_BRAIN2_MODEL" = "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M"
    "LOCAL_GEMMA_MODEL" = "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M"
    "STEVE_WORKER_URL" = "https://steve-ai-assistant.pages.dev"
    "STEVE_DIRECT_WORKER_URL" = "https://steve-ai-assistant.ahad35738.workers.dev"
  }
  foreach ($dk in $defaults.Keys) {
    if (-not $envMap.ContainsKey($dk) -or -not $envMap[$dk]) {
      if (-not $envMap.ContainsKey($dk)) { $orderedKeys.Add($dk) }
      $envMap[$dk] = $defaults[$dk]
    }
  }

  $updates = @{
    "ENGINE_SHARED_SECRET" = $engineSharedSecret
    "STEVE_BRAIN_SYNC_KEY" = $brainSyncKey
    "BRAIN_SYNC_KEY" = $brainSyncKey
  }
  foreach ($uk in $updates.Keys) {
    if (-not $envMap.ContainsKey($uk)) { $orderedKeys.Add($uk) }
    $envMap[$uk] = $updates[$uk]
  }

  $outputLines = New-Object System.Collections.Generic.List[string]
  $outputLines.Add("# Auto-generated by scripts/provision_secrets.ps1 (gitignored, never commit)")
  foreach ($k in $orderedKeys) {
    $outputLines.Add("$k=$($envMap[$k])")
  }
  [System.IO.File]::WriteAllLines($EngineEnvPath, $outputLines, (New-Object System.Text.UTF8Encoding($false)))

  Write-Host ""
  Write-Host "[3/4] Verifying live login endpoint ($WorkerLoginUrl)..." -ForegroundColor Cyan
  $verified = Test-LiveAdminLogin -LoginUrl $WorkerLoginUrl -Username $AdminUsername -PlainPassword $plainPassword
  if (-not $verified) {
    throw "Live login verification did not return HTTP 200."
  }
  Write-Host "[OK] Live login returned HTTP 200 for '$AdminUsername'." -ForegroundColor Green

  Write-Host ""
  Write-Host "[4/4] Paste these two values into Google Colab Secrets (key icon -> Add new secret):" -ForegroundColor Green
  Write-Host "  STEVE_BRAIN_SYNC_KEY = $brainSyncKey" -ForegroundColor Yellow
  Write-Host "  ENGINE_SHARED_SECRET = $engineSharedSecret" -ForegroundColor Yellow
  Write-Host ""
  Write-Host "Provisioning complete! Next: restart Brain 2 daemon (engine\install_windows_autostart.bat)." -ForegroundColor Cyan
} finally {
  $plainPassword = $null
}
