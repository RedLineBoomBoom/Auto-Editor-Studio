$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

Write-Host "`n[1/5] Checking Node.js..." -ForegroundColor Cyan
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Installing Node.js LTS via winget..." -ForegroundColor Yellow
  winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
  $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
}

Write-Host "[2/5] Checking FFmpeg..." -ForegroundColor Cyan
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
  Write-Host "Installing FFmpeg Essentials via winget..." -ForegroundColor Yellow
  winget install --id Gyan.FFmpeg.Essentials -e --silent --accept-package-agreements --accept-source-agreements
  $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
}

Write-Host "[3/5] Installing npm packages..." -ForegroundColor Cyan
npm.cmd install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm install failed." }

Write-Host "[4/5] Building server & Studio UI..." -ForegroundColor Cyan
npm.cmd run server:build
if ($LASTEXITCODE -ne 0) { throw "server:build failed." }
npm.cmd run ui:build
if ($LASTEXITCODE -ne 0) { throw "ui:build failed." }

if (-not (Test-Path (Join-Path $RootDir ".env")) -and (Test-Path (Join-Path $RootDir ".env.example"))) {
  Copy-Item (Join-Path $RootDir ".env.example") (Join-Path $RootDir ".env")
}

Write-Host "[5/5] Creating Desktop shortcut..." -ForegroundColor Cyan
$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "Auto Editor Studio.lnk"))
$Shortcut.TargetPath = Join-Path $RootDir "Auto Editor Studio.exe"
$Shortcut.WorkingDirectory = $RootDir
$Shortcut.IconLocation = Join-Path $RootDir "assets\app-icon.ico"
$Shortcut.Description = "Auto Editor Studio v0.1.0"
$Shortcut.Save()

Write-Host "`nInstallation complete! Launching Auto Editor Studio..." -ForegroundColor Green
Start-Process -FilePath (Join-Path $RootDir "Auto Editor Studio.exe") -WorkingDirectory $RootDir
