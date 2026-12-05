# Spotify Wallpaper Sync — Plugins

Extend **Spotify Wallpaper Sync** cleanly without modifying your core wallpaper setup.

---

## Available Plugins

### `rgb-strip-sync` — RGB Strip Light Sync (`v1.1.0`)

Connects Windows Bluetooth LE LED strips directly to your desktop wallpaper's live **Edge Lighting** colors (`Album color` or sweeping `RGB` rainbow) and **Spotify audio volume** (strictly gated so anime/browser videos never flash your room lights).

#### Quick 1-Line Install (PowerShell)

```powershell
irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/plugins/install-rgb-strip.ps1 | iex
```

*(Already have the app installed? You can also run `spotifysync install-plugin rgb-strip` or `"%LOCALAPPDATA%\SpotifyWallpaperSync\SpotifyWallpaperSync.exe" --install-plugin rgb-strip` offline, then open **Settings → Plugins → Scan BLE**.)*

#### Supported LED Controllers (BLE GATT)

| Protocol | Common Device Names | Write UUID | Notes |
| :--- | :--- | :--- | :--- |
| `melk_oa` | `MELK-OA10`, Lotus Lamp BLE strips | `0000fff3-...` | Full power, HW brightness lock, RGB + wiring remap |
| `elk_bledom` | `ELK-BLEDOM` classic BLE strips | `0000fff3-...` | Full power, HW brightness lock, RGB + wiring remap |
| `triones` | `Triones-*`, HappyLighting | `0000ffd9-...` | Software luminance scaling + wiring remap |
| `magichome` | `LEDnet*`, Magic Home / Zengge | `0000ffe9-...` | Checksummed RGB frames + wiring remap |

#### How It Syncs

1. Open Wallpaper Settings (right-edge dotted chevron `·` or Tray → **Wallpaper Settings (Live)**).
2. Switch to the **Plugins** tab.
3. Click **Scan BLE** and select your RGB strip (e.g., `★ MELK-OA10`).
4. Toggle **Edge lighting** in the **Display** tab between **Album color** (cover art colors) and **RGB** (live 360° rainbow sweep synced to playback).
5. Adjust **LED wiring** (`RGB`, `GRB`, `BRG`, `RBG`, `GBR`, `BGR`) if red and green channels are swapped on your strip.
