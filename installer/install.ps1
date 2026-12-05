$ErrorActionPreference = "Stop"

$AppName = "Spotify Wallpaper Sync"
$ExeName = "SpotifyWallpaperSync.exe"
$RepoRaw = "https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer"
$ReleaseUrl = "https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/latest/download/$ExeName"
$InstallDir = Join-Path $env:LOCALAPPDATA "SpotifyWallpaperSync"
$BinDir = Join-Path $InstallDir "bin"
$TargetExe = Join-Path $InstallDir $ExeName
$StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\$AppName"

Write-Host ""
Write-Host "+------------------------------------------+" -ForegroundColor Cyan
Write-Host "|  Spotify Wallpaper Sync :: Quick Install |" -ForegroundColor White
Write-Host "+------------------------------------------+" -ForegroundColor Cyan
Write-Host ""

# Cleanly uninstall / stop any old version & release profile locks first
Set-Location $env:TEMP
Write-Host "[0/4] Removing previous version & restoring desktop..." -ForegroundColor Yellow
try { $st = Invoke-RestMethod http://127.0.0.1:8787/api/state -TimeoutSec 2; if ($null -ne $st.track -and $null -ne $st.wallpaper_attached) { Invoke-RestMethod -Method Post http://127.0.0.1:8787/api/shutdown -TimeoutSec 3 | Out-Null; Start-Sleep -Milliseconds 900 } } catch {}
Get-Process -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'SpotifyWallpaperSync[\\/]\.(wallpaper|preview|browser)_profile' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 500
# Remove legacy shortcuts & old shared .browser_profile from earlier builds
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $StartMenuDir "$AppName.lnk")
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $InstallDir ".browser_profile")
Remove-Item -Force -ErrorAction SilentlyContinue $TargetExe

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
New-Item -ItemType Directory -Force -Path $StartMenuDir | Out-Null

# 1. Copy local EXE if running from repo/bundle, otherwise download latest from GitHub Releases
$Candidates = @()
if ($PSScriptRoot) {
    $Candidates += (Join-Path $PSScriptRoot $ExeName)
    $Candidates += (Join-Path (Split-Path $PSScriptRoot -Parent) "dist\$ExeName")
}
$SourceExe = $Candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if ($SourceExe) {
    Write-Host "[1/4] Installing local build to $InstallDir..." -ForegroundColor Green
    Copy-Item $SourceExe $TargetExe -Force
} else {
    Write-Host "[1/4] Downloading latest $ExeName from GitHub Releases..." -ForegroundColor Green
    Invoke-WebRequest -Uri $ReleaseUrl -OutFile $TargetExe -UseBasicParsing
}

# 2. Install update & uninstall scripts
Write-Host "[2/4] Installing update & uninstall helpers..." -ForegroundColor Green
$UpdatePath = Join-Path $InstallDir "update.ps1"
$UninstallPath = Join-Path $InstallDir "Uninstall-SpotifyWallpaperSync.ps1"
foreach ($pair in @(
    @{ Name = "update.ps1"; Dst = $UpdatePath },
    @{ Name = "Uninstall-SpotifyWallpaperSync.ps1"; Dst = $UninstallPath }
)) {
    $LocalHelper = if ($PSScriptRoot) { Join-Path $PSScriptRoot $pair.Name } else { "" }
    if ($LocalHelper -and (Test-Path $LocalHelper)) {
        Copy-Item $LocalHelper $pair.Dst -Force
    } else {
        Invoke-WebRequest -Uri "$RepoRaw/$($pair.Name)" -OutFile $pair.Dst -UseBasicParsing
    }
}

# 3. Create 'spotifysync' CLI shim and add bin/ to User PATH
Write-Host "[3/4] Registering 'spotifysync' CLI command..." -ForegroundColor Green
$ShimContent = @"
@echo off
setlocal
if /I "%~1"=="update" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\SpotifyWallpaperSync\update.ps1"
    exit /b %ERRORLEVEL%
)
if /I "%~1"=="uninstall" (
    start "" powershell -NoProfile -ExecutionPolicy Bypass -Command "Set-Location `$env:TEMP; & `"$env:LOCALAPPDATA\SpotifyWallpaperSync\Uninstall-SpotifyWallpaperSync.ps1`""
    exit /b 0
)
if /I "%~1"=="install-plugin" (
    set "PLUG=%~2"
    if "%PLUG%"=="" set "PLUG=rgb-strip"
    "%LOCALAPPDATA%\SpotifyWallpaperSync\SpotifyWallpaperSync.exe" --install-plugin "%PLUG%"
    exit /b %ERRORLEVEL%
)
if "%~1"=="" (
    start "" "%LOCALAPPDATA%\SpotifyWallpaperSync\SpotifyWallpaperSync.exe" --wallpaper
    exit /b 0
)
"%LOCALAPPDATA%\SpotifyWallpaperSync\SpotifyWallpaperSync.exe" %*
"@
Set-Content -Path (Join-Path $BinDir "spotifysync.cmd") -Value $ShimContent -Encoding ASCII

$UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
if (-not $UserPath) { $UserPath = "" }
$PathParts = $UserPath -split ";" | Where-Object { $_ -and $_.Trim() -ne "" }
if ($PathParts -notcontains $BinDir) {
    $NewPath = ($PathParts + $BinDir) -join ";"
    [Environment]::SetEnvironmentVariable("Path", $NewPath, "User")
    $env:Path = "$env:Path;$BinDir"
}

# 4. Create Start Menu & Desktop shortcuts
Write-Host "[4/4] Creating Start Menu & Desktop shortcuts..." -ForegroundColor Green
$Wsh = New-Object -ComObject WScript.Shell

$ScPreview = $Wsh.CreateShortcut((Join-Path $StartMenuDir "$AppName (Preview Window).lnk"))
$ScPreview.TargetPath = $TargetExe
$ScPreview.WorkingDirectory = $InstallDir
$ScPreview.IconLocation = "$TargetExe,0"
$ScPreview.Description = "Open Spotify Wallpaper Sync in Preview Window"
$ScPreview.Save()

$ScWallpaper = $Wsh.CreateShortcut((Join-Path $StartMenuDir "$AppName (Live Wallpaper).lnk"))
$ScWallpaper.TargetPath = $TargetExe
$ScWallpaper.Arguments = "--wallpaper"
$ScWallpaper.WorkingDirectory = $InstallDir
$ScWallpaper.IconLocation = "$TargetExe,0"
$ScWallpaper.Description = "Launch Spotify Wallpaper Sync behind desktop icons"
$ScWallpaper.Save()

$ScUninst = $Wsh.CreateShortcut((Join-Path $StartMenuDir "Uninstall $AppName.lnk"))
$ScUninst.TargetPath = "powershell.exe"
$ScUninst.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$UninstallPath`""
$ScUninst.WorkingDirectory = $env:TEMP
$ScUninst.Description = "Uninstall Spotify Wallpaper Sync"
$ScUninst.Save()

$DesktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "$AppName.lnk"
$ScDesk = $Wsh.CreateShortcut($DesktopLnk)
$ScDesk.TargetPath = $TargetExe
$ScDesk.Arguments = "--wallpaper"
$ScDesk.WorkingDirectory = $InstallDir
$ScDesk.IconLocation = "$TargetExe,0"
$ScDesk.Description = "Launch Spotify Wallpaper Sync behind desktop icons"
$ScDesk.Save()

Write-Host ""
Write-Host "Installed! Launching Spotify Wallpaper Sync..." -ForegroundColor Cyan
Write-Host "  Update anytime:  spotifysync update" -ForegroundColor Gray
Write-Host "  RGB Strip Plugin: spotifysync install-plugin rgb-strip" -ForegroundColor Gray
Write-Host "  Diagnostics:     spotifysync --doctor" -ForegroundColor Gray
Write-Host "  Uninstall:       spotifysync uninstall" -ForegroundColor Gray
Write-Host ""
Start-Process -FilePath $TargetExe -ArgumentList "--wallpaper"
