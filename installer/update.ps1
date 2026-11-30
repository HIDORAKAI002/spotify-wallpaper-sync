$ErrorActionPreference = "Stop"

$ExeName = "SpotifyWallpaperSync.exe"
$InstallDir = Join-Path $env:LOCALAPPDATA "SpotifyWallpaperSync"
$TargetExe = Join-Path $InstallDir $ExeName
$TempExe = Join-Path $InstallDir "$ExeName.new"
$ReleaseUrl = "https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/latest/download/$ExeName"

Write-Host ""
Write-Host "[update] Downloading latest $ExeName from GitHub..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
Invoke-WebRequest -Uri $ReleaseUrl -OutFile $TempExe -UseBasicParsing

Write-Host "[update] Stopping running instance..." -ForegroundColor Yellow
try { Invoke-RestMethod -Method Post http://127.0.0.1:8787/api/shutdown -TimeoutSec 2 | Out-Null } catch {}
Get-Process -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 600

Move-Item -Path $TempExe -Destination $TargetExe -Force
Write-Host "[update] Updated to latest release! Relaunching..." -ForegroundColor Green
Start-Process -FilePath $TargetExe -ArgumentList "--wallpaper"
