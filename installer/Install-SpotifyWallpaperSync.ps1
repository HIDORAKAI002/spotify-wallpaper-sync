$ErrorActionPreference = "Stop"

$AppName = "Spotify Wallpaper Sync"
$ExeName = "SpotifyWallpaperSync.exe"
$InstallDir = Join-Path $env:LOCALAPPDATA "SpotifyWallpaperSync"
$BinDir = Join-Path $InstallDir "bin"
$TargetExe = Join-Path $InstallDir $ExeName
$ReleaseUrl = "https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/latest/download/$ExeName"
$StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\$AppName"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  $AppName - Windows 10/11 Installer" -ForegroundColor White
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Stop any running instance cleanly so desktop wallpaper restores first
try { $st = Invoke-RestMethod http://127.0.0.1:8787/api/state -TimeoutSec 2; if ($null -ne $st.track -and $null -ne $st.wallpaper_attached) { Invoke-RestMethod -Method Post http://127.0.0.1:8787/api/shutdown -TimeoutSec 3 | Out-Null; Start-Sleep -Milliseconds 900 } } catch {}
Get-Process -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
New-Item -ItemType Directory -Force -Path $StartMenuDir | Out-Null

# Locate local EXE or download from GitHub Releases
$LocalCandidates = @(
    (Join-Path $PSScriptRoot $ExeName),
    (Join-Path (Split-Path $PSScriptRoot -Parent) "dist\$ExeName")
)
$SourceExe = $LocalCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($SourceExe) {
    Write-Host "[1/4] Copying $ExeName to $InstallDir..." -ForegroundColor Green
    Copy-Item $SourceExe $TargetExe -Force
} else {
    Write-Host "[1/4] Downloading latest $ExeName from GitHub Releases..." -ForegroundColor Green
    Invoke-WebRequest -Uri $ReleaseUrl -OutFile $TargetExe -UseBasicParsing
}

# Copy update & uninstall helpers + CLI shim
$UninstallDst = Join-Path $InstallDir "Uninstall-SpotifyWallpaperSync.ps1"
foreach ($helper in @("Uninstall-SpotifyWallpaperSync.ps1", "update.ps1")) {
    $src = Join-Path $PSScriptRoot $helper
    if (Test-Path $src) {
        Copy-Item $src (Join-Path $InstallDir $helper) -Force
    }
}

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
    [Environment]::SetEnvironmentVariable("Path", (($PathParts + $BinDir) -join ";"), "User")
    $env:Path = "$env:Path;$BinDir"
}

# Create Start Menu & Desktop Shortcuts
Write-Host "[2/4] Creating Start Menu shortcuts..." -ForegroundColor Green
$Wsh = New-Object -ComObject WScript.Shell

$ScPreview = $Wsh.CreateShortcut((Join-Path $StartMenuDir "$AppName (Preview Window).lnk"))
$ScPreview.TargetPath = $TargetExe
$ScPreview.WorkingDirectory = $InstallDir
$ScPreview.IconLocation = "$TargetExe,0"
$ScPreview.Description = "Open Spotify Wallpaper Sync Preview"
$ScPreview.Save()

$ScWallpaper = $Wsh.CreateShortcut((Join-Path $StartMenuDir "$AppName (Live Wallpaper).lnk"))
$ScWallpaper.TargetPath = $TargetExe
$ScWallpaper.Arguments = "--wallpaper"
$ScWallpaper.WorkingDirectory = $InstallDir
$ScWallpaper.IconLocation = "$TargetExe,0"
$ScWallpaper.Description = "Launch Spotify Wallpaper Sync behind desktop icons"
$ScWallpaper.Save()

if (Test-Path $UninstallDst) {
    $ScUninst = $Wsh.CreateShortcut((Join-Path $StartMenuDir "Uninstall $AppName.lnk"))
    $ScUninst.TargetPath = "powershell.exe"
    $ScUninst.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$UninstallDst`""
    $ScUninst.WorkingDirectory = $env:TEMP
    $ScUninst.Save()
}

$DesktopChoice = Read-Host "[3/4] Create a Desktop shortcut? (Y/n)"
if ($DesktopChoice -ne "n" -and $DesktopChoice -ne "N") {
    $DesktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "$AppName.lnk"
    $ScDesk = $Wsh.CreateShortcut($DesktopLnk)
    $ScDesk.TargetPath = $TargetExe
    $ScDesk.Arguments = "--wallpaper"
    $ScDesk.WorkingDirectory = $InstallDir
    $ScDesk.IconLocation = "$TargetExe,0"
    $ScDesk.Save()
    Write-Host "      Desktop shortcut created." -ForegroundColor Gray
}

$StartupChoice = Read-Host "[4/4] Run automatically on Windows startup? (Y/n)"
$EnableStartup = ($StartupChoice -ne "n" -and $StartupChoice -ne "N")
$RunKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
if ($EnableStartup) {
    Set-ItemProperty -Path $RunKey -Name "SpotifyWallpaperSync" -Value "`"$TargetExe`" --wallpaper"
    Write-Host "      Added to Windows startup." -ForegroundColor Gray
} else {
    Remove-ItemProperty -Path $RunKey -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue
}
$SettingsFile = Join-Path $InstallDir "settings.json"
if (Test-Path $SettingsFile) {
    try {
        $Cfg = Get-Content $SettingsFile -Raw | ConvertFrom-Json
        $Cfg | Add-Member -MemberType NoteProperty -Name "run_on_startup" -Value $EnableStartup -Force
        $Cfg | ConvertTo-Json -Depth 6 | Set-Content $SettingsFile -Encoding UTF8
    } catch {}
}

Write-Host ""
Write-Host "Installation complete!" -ForegroundColor Cyan
$LaunchChoice = Read-Host "Launch Spotify Wallpaper Sync now? (Y/n)"
if ($LaunchChoice -ne "n" -and $LaunchChoice -ne "N") {
    Start-Process -FilePath $TargetExe -ArgumentList "--wallpaper"
}
