# Steve AI Assistant - Automated Cloudflare D1 Memory Backup Script (PowerShell)
param (
    [string]$DatabaseName = "steve-ai-assistant",
    [string]$OutputDir = "..\backups"
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$TargetDir = Join-Path $ScriptDir $OutputDir

if (!(Test-Path $TargetDir)) {
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
}

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$BackupFile = Join-Path $TargetDir "d1_${DatabaseName}_backup_${Timestamp}.sql"

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "  STEVE PLATFORM: CLOUDFLARE D1 MEMORY BACKUP" -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "Database: $DatabaseName"
Write-Host "Destination: $BackupFile"

Set-Location (Join-Path $ScriptDir "..\backend")

try {
    Write-Host "Exporting remote D1 tables and memory records..." -ForegroundColor Yellow
    npx wrangler d1 export $DatabaseName --remote --output=$BackupFile
    if (Test-Path $BackupFile) {
        $FileSize = (Get-Item $BackupFile).Length / 1KB
        Write-Host "SUCCESS: D1 memory backup exported successfully ($([math]::Round($FileSize, 2)) KB)" -ForegroundColor Green
    } else {
        Write-Host "WARNING: Command completed but backup file not found." -ForegroundColor Yellow
    }
} catch {
    Write-Host "ERROR: D1 export failed: $_" -ForegroundColor Red
    exit 1
}

