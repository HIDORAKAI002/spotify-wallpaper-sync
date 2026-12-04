$ErrorActionPreference = "Stop"

$AppName = "Spotify Wallpaper Sync"
$ExeName = "SpotifyWallpaperSync.exe"
$InstallDir = Join-Path $env:LOCALAPPDATA "SpotifyWallpaperSync"
$StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\$AppName"
$TargetExe = Join-Path $InstallDir $ExeName
$TempExe = Join-Path $InstallDir "$ExeName.new"
$ReleaseUrl = "https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/latest/download/$ExeName"
$RepoRaw = "https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer"

Write-Host ""
Write-Host "[update] Downloading latest $ExeName from GitHub..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
Invoke-WebRequest -Uri $ReleaseUrl -OutFile $TempExe -UseBasicParsing

Write-Host "[update] Stopping running instance & cleaning legacy artifacts..." -ForegroundColor Yellow
Set-Location $env:TEMP
try { $st = Invoke-RestMethod http://127.0.0.1:8787/api/state -TimeoutSec 2; if ($null -ne $st.track -and $null -ne $st.wallpaper_attached) { Invoke-RestMethod -Method Post http://127.0.0.1:8787/api/shutdown -TimeoutSec 3 | Out-Null; Start-Sleep -Milliseconds 900 } } catch {}
$deadline = (Get-Date).AddSeconds(4)
while ((Get-Process -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) {
    Get-Process -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 250
}
Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'SpotifyWallpaperSync[\\/]\.(wallpaper|preview|browser)_profile' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $InstallDir ".browser_profile")
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $StartMenuDir "$AppName.lnk")

Move-Item -Path $TempExe -Destination $TargetExe -Force
foreach ($helper in @("update.ps1", "Uninstall-SpotifyWallpaperSync.ps1", "uninstall.ps1")) {
    try {
        Invoke-WebRequest -Uri "$RepoRaw/$helper" -OutFile (Join-Path $InstallDir "$helper.tmp") -UseBasicParsing
        Move-Item -Path (Join-Path $InstallDir "$helper.tmp") -Destination (Join-Path $InstallDir $helper) -Force
    } catch {}
}

Write-Host "[update] Updated to latest release! Relaunching..." -ForegroundColor Green
Start-Process -FilePath $TargetExe -ArgumentList "--wallpaper"
