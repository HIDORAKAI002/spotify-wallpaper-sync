$ErrorActionPreference = "Stop"

$AppName = "Spotify Wallpaper Sync"
$ExeName = "SpotifyWallpaperSync.exe"
$InstallDir = Join-Path $env:LOCALAPPDATA "SpotifyWallpaperSync"
$TargetExe = Join-Path $InstallDir $ExeName
$ReleaseUrl = "https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/latest/download/SpotifyWallpaperSync.exe"
$StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\$AppName"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  $AppName - Windows 10/11 Installer" -ForegroundColor White
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Stop any running instance cleanly
Get-Process -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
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

# Copy uninstaller
$UninstallSrc = Join-Path $PSScriptRoot "Uninstall-SpotifyWallpaperSync.ps1"
$UninstallDst = Join-Path $InstallDir "Uninstall-SpotifyWallpaperSync.ps1"
if (Test-Path $UninstallSrc) {
    Copy-Item $UninstallSrc $UninstallDst -Force
}

# Create Start Menu & Desktop Shortcuts
Write-Host "[2/4] Creating Start Menu shortcuts..." -ForegroundColor Green
$Wsh = New-Object -ComObject WScript.Shell

$ScPreview = $Wsh.CreateShortcut((Join-Path $StartMenuDir "$AppName.lnk"))
$ScPreview.TargetPath = $TargetExe
$ScPreview.WorkingDirectory = $InstallDir
$ScPreview.Description = "Open Spotify Wallpaper Sync Preview"
$ScPreview.Save()

$ScWallpaper = $Wsh.CreateShortcut((Join-Path $StartMenuDir "$AppName (Live Wallpaper).lnk"))
$ScWallpaper.TargetPath = $TargetExe
$ScWallpaper.Arguments = "--wallpaper"
$ScWallpaper.WorkingDirectory = $InstallDir
$ScWallpaper.Description = "Launch Spotify Wallpaper Sync behind desktop icons"
$ScWallpaper.Save()

if (Test-Path $UninstallDst) {
    $ScUninst = $Wsh.CreateShortcut((Join-Path $StartMenuDir "Uninstall $AppName.lnk"))
    $ScUninst.TargetPath = "powershell.exe"
    $ScUninst.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$UninstallDst`""
    $ScUninst.WorkingDirectory = $InstallDir
    $ScUninst.Save()
}

$DesktopChoice = Read-Host "[3/4] Create a Desktop shortcut? (Y/n)"
if ($DesktopChoice -ne "n" -and $DesktopChoice -ne "N") {
    $DesktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "$AppName.lnk"
    $ScDesk = $Wsh.CreateShortcut($DesktopLnk)
    $ScDesk.TargetPath = $TargetExe
    $ScDesk.Arguments = "--wallpaper"
    $ScDesk.WorkingDirectory = $InstallDir
    $ScDesk.Save()
    Write-Host "      Desktop shortcut created." -ForegroundColor Gray
}

$StartupChoice = Read-Host "[4/4] Run automatically on Windows startup? (Y/n)"
if ($StartupChoice -ne "n" -and $StartupChoice -ne "N") {
    $RunKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
    Set-ItemProperty -Path $RunKey -Name "SpotifyWallpaperSync" -Value "`"$TargetExe`" --wallpaper"
    Write-Host "      Added to Windows startup." -ForegroundColor Gray
}

Write-Host ""
Write-Host "Installation complete!" -ForegroundColor Cyan
$LaunchChoice = Read-Host "Launch Spotify Wallpaper Sync now? (Y/n)"
if ($LaunchChoice -ne "n" -and $LaunchChoice -ne "N") {
    Start-Process -FilePath $TargetExe -ArgumentList "--wallpaper"
}
