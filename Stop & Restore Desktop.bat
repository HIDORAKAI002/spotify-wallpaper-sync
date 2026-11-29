@echo off
powershell -NoProfile -Command "try { Invoke-RestMethod -Method Post http://127.0.0.1:8787/api/wallpaper/detach | Out-Null } catch {}; $c = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue; if ($c) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue }"
echo Spotify Wallpaper Sync stopped and desktop wallpaper restored!
timeout /t 2 >nul
