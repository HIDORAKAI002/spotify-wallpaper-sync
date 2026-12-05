<div align="center">

# ✦ Spotify Wallpaper Sync

### *Live synced lyrics, album-art color themes & shooting-star typography behind your Windows desktop icons.*

<br/>

[![Download v1.1.0](https://img.shields.io/badge/Download-SpotifyWallpaperSync.exe%20v1.1.0-1DB954?style=for-the-badge&logo=spotify&logoColor=white)](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/tag/v1.1.0)
[![Plugins](https://img.shields.io/badge/Plugins-RGB%20Strip%20Sync-FF6B6B?style=for-the-badge)](plugins/README.md)
[![Setup Guide](https://img.shields.io/badge/Guide-Every%20Feature-376BFF?style=for-the-badge)](GUIDE.md)
[![Windows 10 / 11](https://img.shields.io/badge/Windows-10%20%26%2011-0078D6?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/latest)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-FFD43B?style=for-the-badge&logo=python&logoColor=306998)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-A855F7?style=for-the-badge)](LICENSE)

<br/>

**[Overview](#-highlights)** · **[Quick Start](#-quick-start)** · **[🔌 Plugins (`plugins/`)](plugins/README.md)** · **[Setup Guide](GUIDE.md)** · **[Latest Release (v1.1.0)](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/tag/v1.1.0)**

<br/>

![Spotify Wallpaper Sync Live Desktop Preview](assets/preview.gif)

</div>

---

## ✨ Highlights

| Feature | What It Does |
| :--- | :--- |
| 🎯 **Spotify-Only Locked Sync** | Locks cleanly onto **Spotify Desktop** and **Spotify Web (`open.spotify.com`)** via Windows GSMTC + CoreAudio per-app gating & optional [Spotify Web bridge](extensions/chrome-media-bridge/), ignoring anime sites, YouTube, and non-Spotify video audio |
| 🌠 **9 Kinetic Text FX + Chat & GTA Mode** | **Fade**, **Pop**, **Slide**, **Curtain**, **Cylinder**, **Scramble**, **Skew Bounce**, **Optical Focus**, and **Converge** with 8-word FIFO dissolve, WAAPI-animated **Chat** bubbles, inline word emojis, and **Shooting Star / Constellation / Beat Pulse / Minimal Drift / ASCII Rain** |
| 💡 **RGB Strip Light Plugin (`Plugins` Tab)** | Pairs Windows Bluetooth LE RGB strips (`MELK-OA`, `ELK-BLEDOM`, `Triones`, `MagicHome`) to mirror live Edge Lighting colors and Spotify audio volume |
| 📱 **Windows 10/11 + Android** | Native Windows 10 & 11 (`Progman`/`WorkerW`) desktop embedding + Kotlin Android Live Wallpaper (`android/`) sharing the same 60 FPS Canvas renderer |
| 🌬️ **Breath-Aware & Offset Memory** | Fetches synced LRC lyrics from [LRCLIB](https://lrclib.net/), pauses naturally on punctuation, and remembers per-track sync offsets |
| 🎨 **Album-Art Color Themes** | Extracts dominant & vibrant colors from the playing song's cover art in real time |
| 🎧 **Spotify-Gated Loopback Audio** | Captures Windows WASAPI loopback FFT gated via CoreAudio to Spotify output for beat-reactive EQ bars, edge lighting & room LEDs |
| ⌨️ **ASCII HUD & Command Palette** | Toggle minimal ASCII Clock, live `[mm:ss] [B/M/H] [60fps]` Telemetry HUD, `[A]`/`[T]`/`[E]`/`[M]`/`[C]` shortcuts, and `/` or `Ctrl+K` command palette |

---

## 🔌 Plugins

Manage installed plugins directly from the **Plugins** tab inside the desktop wallpaper side panel, or browse [`plugins/`](plugins/README.md):

### 1-Line Install: RGB Strip Light Sync *(Windows BLE)*
```powershell
irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/plugins/install-rgb-strip.ps1 | iex
```
Already installed via EXE/CLI? Run `spotifysync install-plugin rgb-strip`, then open **Wallpaper Settings → Plugins → Scan BLE**.

---

## 🎨 Themes & Live Customization

Switch everything on the fly without restarting:

- 🖤 **Monochrome** — Pure `#000000` AMOLED black with crisp white typography and star trails
- 🌈 **Album Colors** — Deepened album-art background, tinted UI badge, and vibrant cover-matched lyrics
- ✨ **Black + Album Lyrics** — Pure `#000000` background with album-colored lyrics and beat-reactive glow
- 🖼️ **Album Cover** — Blurred, darkened HD song album artwork directly behind your lyrics

Customize **Text Font** (`Cormorant`, `Playfair`, `Clean Sans`, `Mono`), **9 Text Animations**, **Edge Lighting** (`Album color` / `RGB`), **Lyric Emojis**, **Word / Phrase / Chat Mode**, **Sync Offset**, and **Demo Mode** from the side drawer or System Tray.

---

## 🚀 Quick Start

### Option 1: 1-Line Install & Update *(Recommended)*
Open PowerShell and run:
```powershell
irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer/install.ps1 | iex
```
That downloads the latest EXE, adds shortcuts, and registers the **`spotifysync`** command in your terminal:
- **Update anytime:** `spotifysync update` *(or `irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer/update.ps1 | iex`)*
- **Install RGB Strip Plugin:** `spotifysync install-plugin rgb-strip`
- **Diagnostics:** `spotifysync --doctor`
- **Uninstall:** `spotifysync uninstall`

> **Using Scoop?**
> ```powershell
> scoop bucket add spotifysync https://github.com/HIDORAKAI002/spotify-wallpaper-sync
> scoop install spotify-wallpaper-sync
> scoop update spotify-wallpaper-sync
> ```

### Option 2: Local Windows Installer
1. Clone or download the repo and double-click **`installer/Setup.bat`**.
2. It installs `SpotifyWallpaperSync.exe` to `%LOCALAPPDATA%\SpotifyWallpaperSync\`, adds Start Menu & Desktop shortcuts, and optionally enables Windows startup.

### Option 3: Standalone `.exe` *(No Python Required)*

1. Download **`SpotifyWallpaperSync.exe`** from [**Releases (v1.1.0)**](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/tag/v1.1.0).
2. Double-click `SpotifyWallpaperSync.exe` for the preview window, or launch directly behind your icons:
   ```bat
   .\SpotifyWallpaperSync.exe --wallpaper
   ```
3. Right-click the **System Tray icon** anytime for **Wallpaper Settings (Live)**, **Open Preview Window**, or **Quit & Restore Desktop**.

See [**GUIDE.md**](GUIDE.md) and [**plugins/README.md**](plugins/README.md) for full details.

### Option 4: Run from Source

```bash
git clone https://github.com/HIDORAKAI002/spotify-wallpaper-sync.git
cd "spotify-wallpaper-sync"
pip install -r requirements.txt
python server.py --wallpaper
```

---

<details>
<summary><b>🛠️ Architecture & Build Instructions</b></summary>

<br/>

| Module | Responsibility |
| :--- | :--- |
| `server.py` | `aiohttp` HTTP + WebSocket server, `AppRunner` lifecycle, settings persistence, CoreAudio gating, dynamic plugin loading |
| `plugins/strip_sync.py` | Modular BLE RGB strip driver (`MELK-OA`, `ELK-BLEDOM`, `Triones`, `MagicHome`) syncing live edge colors + volume |
| `spotify_media.py` | WinRT GSMTC session tracker locked strictly to Spotify Desktop & Spotify Web with async Pillow palette + HD artwork upgrade |
| `media_fallback.py` | Pure ctypes CoreAudio active-session meter, Spotify title parser, iTunes cover art fetcher & media key controls |
| `lyrics_engine.py` | LRCLIB exact + fuzzy lyric fetcher, local JSON cache, punctuation-aware LRC parser |
| `audio_analyzer.py` | Windows WASAPI loopback capture + NumPy FFT band energy & beat detection gated to Spotify audio |
| `wallpaper_host.py` | Windows 10 & 11 24H2+ `Progman`/`WorkerW` attachment, orphan profile cleanup, verified browser host (`SWS::WallpaperLayer`), `DesktopMouseBridge` |
| `tray_icon.py` | `pystray` Windows System Tray menu for live settings, RGB strip status toggle, and clean desktop restore |
| `static/` | 60 FPS HTML5 Canvas renderer (`wallpaper.js`) with 9 kinetic text FX, WAAPI Chat bubbles, and 6-tab settings drawer |

### Build the `.exe`

```bash
pip install pyinstaller
pyinstaller --noconfirm SpotifyWallpaperSync.spec
```

</details>

---

<div align="center">

Licensed under the [**MIT License**](LICENSE) · Built by [**HIDORAKAI002**](https://github.com/HIDORAKAI002)

</div>
