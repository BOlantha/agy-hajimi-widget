<#
.SYNOPSIS
  AGY Hajimi Widget - One-line installer / updater / uninstaller for Windows.
.EXAMPLE
  irm https://raw.githubusercontent.com/BOlantha/agy-hajimi-widget/main/install.ps1 | iex
#>
param(
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$RepoUrl = 'https://github.com/BOlantha/agy-hajimi-widget.git'
$ZipUrl  = 'https://github.com/BOlantha/agy-hajimi-widget/archive/refs/heads/main.zip'
$PluginsDir = Join-Path $env:USERPROFILE '.gemini\config\plugins'
$TargetDir  = Join-Path $PluginsDir 'agy-hajimi-widget'
$LegacyDir  = Join-Path $PluginsDir 'hajimi-widget'

if ($Uninstall) {
  foreach ($dir in @($TargetDir, $LegacyDir)) {
    if (Test-Path $dir) {
      Remove-Item $dir -Recurse -Force
      Write-Host "[OK] Removed $dir" -ForegroundColor Green
    }
  }
  Write-Host "AGY Hajimi Widget uninstalled. Restart Antigravity to complete cleanup." -ForegroundColor Cyan
  exit 0
}

Write-Host "==> Installing AGY Hajimi Widget..." -ForegroundColor Cyan

# Check Node.js
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host "[WARN] Node.js 20+ not found in PATH. Antigravity sidecar requires Node.js." -ForegroundColor Yellow
} else {
  Write-Host "[OK] Node.js: $(node -v)" -ForegroundColor Green
}

New-Item -ItemType Directory -Path $PluginsDir -Force | Out-Null

# Reuse existing legacy folder if present and target doesn't exist
if ((Test-Path $LegacyDir) -and -not (Test-Path $TargetDir)) {
  $TargetDir = $LegacyDir
}

$gitCmd = Get-Command git -ErrorAction SilentlyContinue
if ($gitCmd) {
  if (Test-Path (Join-Path $TargetDir '.git')) {
    Write-Host "==> Existing git install found at $TargetDir, updating..." -ForegroundColor Cyan
    git -C $TargetDir pull --ff-only
  } else {
    if (Test-Path $TargetDir) { Remove-Item $TargetDir -Recurse -Force }
    git clone --depth 1 $RepoUrl $TargetDir
  }
} else {
  Write-Host "==> git not found, downloading zip archive..." -ForegroundColor Yellow
  $tmpZip = Join-Path $env:TEMP "agy-hajimi-widget-$(Get-Random).zip"
  $tmpDir = Join-Path $env:TEMP "agy-hajimi-widget-$(Get-Random)"
  Invoke-WebRequest -Uri $ZipUrl -OutFile $tmpZip
  Expand-Archive -Path $tmpZip -DestinationPath $tmpDir -Force
  if (Test-Path $TargetDir) { Remove-Item $TargetDir -Recurse -Force }
  Move-Item (Join-Path $tmpDir 'agy-hajimi-widget-main') $TargetDir
  Remove-Item $tmpZip, $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
}

if (-not (Test-Path (Join-Path $TargetDir 'plugin.json'))) {
  throw "Installation verification failed: plugin.json missing in $TargetDir"
}

Write-Host ""
Write-Host "[SUCCESS] AGY Hajimi Widget installed to:" -ForegroundColor Green
Write-Host "          $TargetDir" -ForegroundColor White
Write-Host "          Restart Antigravity (or enable it in Plugins Manager) to see Hajimi-chan!" -ForegroundColor Cyan
