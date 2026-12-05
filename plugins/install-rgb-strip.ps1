$ErrorActionPreference = "Stop"

$AppName = "Spotify Wallpaper Sync"
$RepoRawPlugins = "https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/plugins"
$CoreInstallUrl = "https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer/install.ps1"
$InstallDir = Join-Path $env:LOCALAPPDATA "SpotifyWallpaperSync"
$PluginDir = Join-Path $InstallDir "plugins\rgb-strip-sync"
$TargetExe = Join-Path $InstallDir "SpotifyWallpaperSync.exe"
$SettingsPath = Join-Path $InstallDir "settings.json"

Write-Host ""
Write-Host "+-------------------------------------------------+" -ForegroundColor Cyan
Write-Host "|  Spotify Wallpaper Sync :: RGB Strip Plugin     |" -ForegroundColor White
Write-Host "+-------------------------------------------------+" -ForegroundColor Cyan
Write-Host ""

# 1. Install base app if not yet present on the machine
if (-not (Test-Path $TargetExe)) {
    Write-Host "[1/4] Base app not found yet - installing Spotify Wallpaper Sync first..." -ForegroundColor Yellow
    $LocalInstaller = $null
    if ($PSScriptRoot) {
        $Candidate = Join-Path (Split-Path $PSScriptRoot -Parent) "installer\install.ps1"
        if (Test-Path $Candidate) { $LocalInstaller = $Candidate }
    }
    if ($LocalInstaller) {
        & $LocalInstaller
    } else {
        Invoke-Expression (Invoke-RestMethod -Uri $CoreInstallUrl -UseBasicParsing)
    }
}

# 2. Gracefully stop running wallpaper so plugin + settings apply cleanly
try {
    $st = Invoke-RestMethod http://127.0.0.1:8787/api/state -TimeoutSec 2
    if ($null -ne $st.track) {
        Invoke-RestMethod -Method Post http://127.0.0.1:8787/api/shutdown -TimeoutSec 3 | Out-Null
        Start-Sleep -Milliseconds 800
    }
} catch {}
Get-Process -Name "SpotifyWallpaperSync" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# 3. Install RGB Strip Sync plugin files
Write-Host "[2/4] Installing RGB Strip Sync plugin into $PluginDir..." -ForegroundColor Green
New-Item -ItemType Directory -Force -Path $PluginDir | Out-Null

$LocalPluginPy = if ($PSScriptRoot) { Join-Path $PSScriptRoot "strip_sync.py" } else { "" }
$LocalManifest = if ($PSScriptRoot) { Join-Path $PSScriptRoot "rgb-strip-sync\plugin.json" } else { "" }

if ($LocalPluginPy -and (Test-Path $LocalPluginPy)) {
    Copy-Item $LocalPluginPy (Join-Path $PluginDir "strip_sync.py") -Force
} else {
    Invoke-WebRequest -Uri "$RepoRawPlugins/strip_sync.py" -OutFile (Join-Path $PluginDir "strip_sync.py") -UseBasicParsing
}

if ($LocalManifest -and (Test-Path $LocalManifest)) {
    Copy-Item $LocalManifest (Join-Path $PluginDir "plugin.json") -Force
} else {
    Invoke-WebRequest -Uri "$RepoRawPlugins/rgb-strip-sync/plugin.json" -OutFile (Join-Path $PluginDir "plugin.json") -UseBasicParsing
}

# 4. Enable plugin cleanly inside settings.json without touching existing theme/lyrics preferences
Write-Host "[3/4] Enabling RGB Strip Sync in settings.json..." -ForegroundColor Green
$Cfg = @{}
if (Test-Path $SettingsPath) {
    try {
        $Parsed = Get-Content $SettingsPath -Raw -Encoding UTF8 | ConvertFrom-Json
        foreach ($prop in $Parsed.PSObject.Properties) {
            $Cfg[$prop.Name] = $prop.Value
        }
    } catch {}
}
$StripCfg = @{
    enabled = $true
    auto_connect = $true
    address = ""
    name = ""
    protocol = "melk_oa"
    color_order = "RGB"
}
if ($Cfg.ContainsKey("strip_light") -and $null -ne $Cfg["strip_light"]) {
    foreach ($prop in $Cfg["strip_light"].PSObject.Properties) {
        $StripCfg[$prop.Name] = $prop.Value
    }
}
$StripCfg["enabled"] = $true
$StripCfg["auto_connect"] = $true
$Cfg["strip_light"] = $StripCfg
$JsonOut = $Cfg | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($SettingsPath, $JsonOut, (New-Object System.Text.UTF8Encoding($false)))

# 5. Relaunch wallpaper cleanly if EXE exists
if (Test-Path $TargetExe) {
    Write-Host "[4/4] Launching Spotify Wallpaper Sync..." -ForegroundColor Green
    Start-Process -FilePath $TargetExe -ArgumentList "--wallpaper" -WorkingDirectory $InstallDir
}

Write-Host ""
Write-Host "RGB Strip Light Sync plugin installed!" -ForegroundColor Green
Write-Host "Next: Click the right-edge dotted arrow -> Plugins -> Scan BLE to pair your LED strip." -ForegroundColor Gray
Write-Host ""
