$ErrorActionPreference = "SilentlyContinue"
$AppName = "Spotify Wallpaper Sync"
$InstallDir = Join-Path $env:LOCALAPPDATA "SpotifyWallpaperSync"
$StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\$AppName"
$DesktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "$AppName.lnk"

# Leave $InstallDir before attempting removal so we never hold a CWD handle lock
Set-Location $env:TEMP

Write-Host "Stopping Spotify Wallpaper Sync and restoring desktop..." -ForegroundColor Yellow
try { $st = Invoke-RestMethod http://127.0.0.1:8787/api/state -TimeoutSec 2; if ($null -ne $st.track -and $null -ne $st.wallpaper_attached) { Invoke-RestMethod -Method Post http://127.0.0.1:8787/api/shutdown -TimeoutSec 3 | Out-Null; Start-Sleep -Milliseconds 900 } } catch {}
Get-Process -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# Release locks held by our isolated wallpaper/preview Edge/Chrome profiles only
Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'SpotifyWallpaperSync[\\/]\.(wallpaper|preview|browser)_profile' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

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
