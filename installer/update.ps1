$ErrorActionPreference = "Stop"

$ExeName = "SpotifyWallpaperSync.exe"
$InstallDir = Join-Path $env:LOCALAPPDATA "SpotifyWallpaperSync"
$TargetExe = Join-Path $InstallDir $ExeName
$TempExe = Join-Path $InstallDir "$ExeName.new"
$ReleaseUrl = "https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/latest/download/$ExeName"
$RepoRaw = "https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer"

Write-Host ""
Write-Host "[update] Downloading latest $ExeName from GitHub..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
Invoke-WebRequest -Uri $ReleaseUrl -OutFile $TempExe -UseBasicParsing

Write-Host "[update] Stopping running instance..." -ForegroundColor Yellow
try { Invoke-RestMethod -Method Post http://127.0.0.1:8787/api/shutdown -TimeoutSec 3 | Out-Null; Start-Sleep -Milliseconds 900 } catch {}
$deadline = (Get-Date).AddSeconds(4)
while ((Get-Process -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) {
    Get-Process -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 250
}

Move-Item -Path $TempExe -Destination $TargetExe -Force
foreach ($helper in @("update.ps1", "Uninstall-SpotifyWallpaperSync.ps1")) {
    try {
        Invoke-WebRequest -Uri "$RepoRaw/$helper" -OutFile (Join-Path $InstallDir "$helper.tmp") -UseBasicParsing
        Move-Item -Path (Join-Path $InstallDir "$helper.tmp") -Destination (Join-Path $InstallDir $helper) -Force
    } catch {}
}

Write-Host "[update] Updated to latest release! Relaunching..." -ForegroundColor Green
Start-Process -FilePath $TargetExe -ArgumentList "--wallpaper"
