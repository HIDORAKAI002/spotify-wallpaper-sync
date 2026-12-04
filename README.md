<div align="center">

# ✦ Spotify Wallpaper Sync

### *Live synced lyrics, album-art color themes & shooting-star typography behind your Windows desktop icons.*

<br/>

[![Download v1.0.0](https://img.shields.io/badge/Download-SpotifyWallpaperSync.exe-1DB954?style=for-the-badge&logo=spotify&logoColor=white)](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/tag/v1.0.0)
[![Setup Guide](https://img.shields.io/badge/Guide-Every%20Feature-FF6B6B?style=for-the-badge)](GUIDE.md)
[![Windows 10 / 11](https://img.shields.io/badge/Windows-10%20%26%2011-0078D6?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/tag/v1.0.0)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-FFD43B?style=for-the-badge&logo=python&logoColor=306998)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-A855F7?style=for-the-badge)](LICENSE)

<br/>

![Spotify Wallpaper Sync Live Desktop Preview](assets/preview.gif)

</div>

---

## ✨ Highlights

| Feature | What It Does |
| :--- | :--- |
| 🎯 **3-Layer Resilient Sync** | Reads active track, cover art & timestamps via Windows GSMTC with automatic CoreAudio + verified window-title fallback (`media_fallback.py`) and optional Chrome/Edge bridge extension (`Spotify`, `YouTube Music`, `Chrome/Edge`) |
| 🌠 **5 Effects + Chat & GTA Mode** | Switch between **Shooting Star**, **Constellation**, **Beat Pulse**, **Minimal Drift**, and **ASCII Rain** (`Word` / `Phrase` / **Chat** modes + `GTA Switch` track transitions) |
| 📱 **Windows 10/11 + Android** | Native Windows 10 & 11 (`Progman`/`WorkerW`) desktop embedding + Kotlin Android Live Wallpaper (`android/`) sharing the same 60 FPS Canvas renderer |
| 🌬️ **Breath-Aware & Offset Memory** | Fetches synced LRC lyrics from [LRCLIB](https://lrclib.net/), pauses naturally on punctuation, and remembers per-track sync offsets |
| 🎨 **Album-Art Color Themes** | Extracts dominant & vibrant colors from the playing song's cover art in real time |
| 🎧 **Zero-Mic Audio Reactivity** | Captures system output via Windows WASAPI loopback for live EQ bars and beat-reactive glow |
| ⌨️ **ASCII HUD & Command Palette** | Toggle minimal ASCII Clock, live `[mm:ss] [B/M/H] [60fps]` Telemetry HUD, keyboard shortcuts, and `/` or `Ctrl+K` command palette |
| 🖱️ **Desktop, Tray & CLI** | Live settings drawer, System Tray Theme/Effect submenus, `--doctor` self-diagnostics, and `--status` / `--theme` / `--effect` CLI flags |

---

## 🎨 Themes & Live Customization

Switch everything on the fly without restarting:

- 🖤 **Monochrome** — Pure `#000000` AMOLED black with crisp white typography and star trails
- 🌈 **Album Colors** — Deepened album-art background, tinted UI badge, and vibrant cover-matched lyrics
- ✨ **Black + Album Lyrics** — Pure `#000000` background with album-colored lyrics and beat-reactive glow
- 🖼️ **Album Cover** — Softly blurred, dimmed live song album artwork directly behind your lyrics

Customize **Text Font** (`Cormorant`, `Playfair`, `Clean Sans`, `Mono`), **Star & Trail Size** (`0.5x – 2.5x`), **Word / Phrase Mode**, **Sync Offset** (`±100ms`), and **Demo Mode** from the desktop drawer or System Tray.

---

## 🚀 Quick Start

### Option 1: 1-Line Install & Update *(Recommended)*
Open PowerShell and run:
```powershell
irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer/install.ps1 | iex
```
That downloads the latest EXE, adds shortcuts, and registers the **`spotifysync`** command in your terminal:
- **Update anytime:** `spotifysync update` *(or `irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer/update.ps1 | iex`)*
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

1. Download **`SpotifyWallpaperSync.exe`** from [**Releases (v1.0.0)**](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/tag/v1.0.0).
2. Double-click `SpotifyWallpaperSync.exe` for the preview window, or launch directly behind your icons:
   ```powershell
   .\SpotifyWallpaperSync.exe --wallpaper
   ```
3. Right-click the **System Tray icon** anytime for **Wallpaper Settings (Live)**, **Open Preview Window**, or **Quit & Restore Desktop**.

See [**GUIDE.md**](GUIDE.md) for the complete walkthrough of every theme, visual effect, shortcut, and setting.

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
| `server.py` | `aiohttp` HTTP + WebSocket server, `AppRunner` lifecycle, settings persistence, 120ms media polling |
| `spotify_media.py` | WinRT GSMTC session tracker with non-blocking timeout/backoff, fallback bridge orchestration, async Pillow palette extraction |
| `media_fallback.py` | Pure ctypes CoreAudio active-session meter, verified browser/player title parser, iTunes cover art fetcher & media key controls |
| `lyrics_engine.py` | LRCLIB exact + fuzzy lyric fetcher, local JSON cache, punctuation-aware LRC parser |
| `audio_analyzer.py` | Windows WASAPI loopback capture + NumPy FFT band energy & beat detection |
| `wallpaper_host.py` | Windows 10 & 11 24H2+ `Progman`/`WorkerW` attachment, verified browser host (`SWS::WallpaperLayer`), `DesktopMouseBridge` |
| `tray_icon.py` | `pystray` Windows System Tray menu for live settings and clean desktop restore |
| `static/` | 60 FPS HTML5 Canvas renderer (`wallpaper.js`), AMOLED UI & settings drawer (`index.html`, `styles.css`) |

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
