<#
.SYNOPSIS
  Zero-leak secret provisioning script for Steve AI (Cloudflare Worker + Local Engine + Colab).

.DESCRIPTION
  - Prompts securely for a new steve_admin password (hidden SecureString input).
  - Computes PBKDF2-SHA256 hash in exact `hex_salt:100000:hex_hash` format compatible with backend/src/auth.ts.
  - Generates 32-byte CSPRNG hex secrets for JWT_SECRET, BRAIN_SYNC_KEY, and ENGINE_SHARED_SECRET.
  - Uploads secrets to Cloudflare Worker via `npx wrangler secret put`.
  - Updates gitignored `engine/.env` while preserving existing Ollama / worker settings.
  - Prints the exact 2 secrets to save in Google Colab Secrets (STEVE_BRAIN_SYNC_KEY, ENGINE_SHARED_SECRET).
#>

[CmdletBinding()]
param(
  [switch]$DryRun,
  [string]$VerifyPasswordPlain = ""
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

if ($DryRun -and $VerifyPasswordPlain) {
  $testHash = New-Pbkdf2Record -PlainPassword $VerifyPasswordPlain
  Write-Output $testHash
  exit 0
}

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " Steve AI Zero-Leak Secret Provisioner" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

if ($DryRun) {
  Write-Host "[DRY-RUN] Checking Wrangler, Node, and PBKDF2 format compatibility without modifying Cloudflare or engine/.env..." -ForegroundColor Yellow
  $sampleHash = New-Pbkdf2Record -PlainPassword ("dry_run_check_" + (New-RandomHex -ByteCount 8))
  $parts = $sampleHash.Split(":")
  if ($parts.Length -ne 3 -or $parts[0].Length -ne 32 -or $parts[1] -ne "100000" -or $parts[2].Length -ne 64) {
    throw "PBKDF2 format check failed: $sampleHash"
  }
  Write-Host "[DRY-RUN] PBKDF2-SHA256 hash format valid (hex_salt:100000:hex_hash)." -ForegroundColor Green
  exit 0
}

$pw1Secure = Read-Host -Prompt "Enter new password for steve_admin (minimum 8 chars)" -AsSecureString
$pw2Secure = Read-Host -Prompt "Confirm new password for steve_admin" -AsSecureString

$pw1 = ConvertFrom-SecureStringPlain -SecureValue $pw1Secure
$pw2 = ConvertFrom-SecureStringPlain -SecureValue $pw2Secure

if (-not $pw1 -or $pw1.Length -lt 8) {
  throw "Admin password must be at least 8 characters long."
}
if ($pw1 -cne $pw2) {
  throw "Passwords do not match. Aborting without changes."
}

$adminPasswordHash = New-Pbkdf2Record -PlainPassword $pw1
$pw1 = $null
$pw2 = $null

$jwtSecret = New-RandomHex -ByteCount 32
$brainSyncKey = New-RandomHex -ByteCount 32
$engineSharedSecret = New-RandomHex -ByteCount 32

Write-Host ""
Write-Host "[1/3] Provisioning Cloudflare Worker production secrets via wrangler..." -ForegroundColor Cyan

Push-Location $BackendDir
try {
  $secretsToPush = @(
    @{ Name = "ADMIN_PASSWORD_HASH"; Value = $adminPasswordHash },
    @{ Name = "JWT_SECRET"; Value = $jwtSecret },
    @{ Name = "BRAIN_SYNC_KEY"; Value = $brainSyncKey },
    @{ Name = "ENGINE_SHARED_SECRET"; Value = $engineSharedSecret }
  )

  foreach ($item in $secretsToPush) {
    Write-Host "  -> Setting $($item.Name)..." -ForegroundColor Gray
    $item.Value | npx wrangler secret put $item.Name
    if ($LASTEXITCODE -ne 0) {
      throw "wrangler secret put failed for $($item.Name)"
    }
  }
} finally {
  Pop-Location
}

Write-Host ""
Write-Host "[2/3] Updating gitignored $EngineEnvPath (preserving existing Ollama/Worker config)..." -ForegroundColor Cyan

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
Write-Host "[3/3] Paste these two values into Google Colab Secrets (key icon -> Add new secret):" -ForegroundColor Green
Write-Host "  STEVE_BRAIN_SYNC_KEY = $brainSyncKey" -ForegroundColor Yellow
Write-Host "  ENGINE_SHARED_SECRET = $engineSharedSecret" -ForegroundColor Yellow
Write-Host ""
Write-Host "Provisioning complete! Next: restart Brain 2 daemon (`engine\install_windows_autostart.bat`)." -ForegroundColor Cyan
