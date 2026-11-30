$ErrorActionPreference = "SilentlyContinue"
$AppName = "Spotify Wallpaper Sync"
$InstallDir = Join-Path $env:LOCALAPPDATA "SpotifyWallpaperSync"
$StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\$AppName"
$DesktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "$AppName.lnk"

Write-Host "Stopping Spotify Wallpaper Sync and restoring desktop..." -ForegroundColor Yellow
try { Invoke-RestMethod -Method Post http://127.0.0.1:8787/api/shutdown -TimeoutSec 2 | Out-Null } catch {}
Get-Process -Name "SpotifyWallpaperSync" | Stop-Process -Force
Start-Sleep -Milliseconds 600

Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "SpotifyWallpaperSync"
$BinDir = Join-Path $InstallDir "bin"
$UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($UserPath) {
    $Cleaned = ($UserPath -split ";" | Where-Object { $_ -and $_ -ne $BinDir }) -join ";"
    [Environment]::SetEnvironmentVariable("Path", $Cleaned, "User")
}
Remove-Item -Recurse -Force $StartMenuDir
Remove-Item -Force $DesktopLnk
Remove-Item -Recurse -Force $InstallDir

Write-Host "Spotify Wallpaper Sync has been uninstalled and your desktop is restored." -ForegroundColor Green
Start-Sleep -Seconds 2
