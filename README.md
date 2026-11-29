<div align="center">

# Spotify Wallpaper Sync

**Live synced lyrics, album-art color themes, and audio-reactive shooting-star typography running directly behind your Windows 10 & 11 desktop icons.**

[![License: MIT](https://img.shields.io/badge/License-MIT-white.svg?style=flat-square)](LICENSE)
[![Platform: Windows 10 / 11](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-0078D6.svg?style=flat-square)](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/latest)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-3776AB.svg?style=flat-square)](https://www.python.org/)
[![Release](https://img.shields.io/github/v/release/HIDORAKAI002/spotify-wallpaper-sync?style=flat-square)](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/tag/v1.0.0)

[**Download Windows `.exe` (v1.0.0)**](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/tag/v1.0.0) · [**Report a Bug**](../../issues)

<br/>

![Spotify Wallpaper Sync Live Desktop Preview](assets/preview.gif)

</div>

---

## What It Does

Spotify Wallpaper Sync turns your Windows desktop into a minimal, AMOLED-black lyric canvas that reacts to whatever music is playing on **Spotify**, **YouTube**, or any **Chrome/Edge media tab** without needing private Spotify API keys.

- **Zero-API Media & Timeline Sync**: Reads active track metadata, cover art, and playback timestamps directly from Windows Global System Media Transport Controls (GSMTC).
- **Breath-Aware Lyric Timing**: Fetches synced LRC timelines from [LRCLIB](https://lrclib.net/) and spaces word-level animations with punctuation-aware breath pauses so lyrics wait naturally between phrases.
- **Smooth 60 FPS Shooting-Star Canvas**: Collision-free word and phrase placement with `easeOutCubic` star flights, lingering light trails, and smooth text fade-in / fade-out.
- **Album Art Color Extraction & 3 Themes**:
  - **Monochrome**: Pure `#000000` AMOLED black with crisp white typography.
  - **Album Colors**: Extracts dominant and vibrant colors from the active track's album art for background, foreground, and lyrics.
  - **Black + Album Lyrics**: Pure `#000000` background paired with album-tinted lyrics and subtle beat-reactive glow.
- **Zero-Mic Audio Reactivity**: Captures system output via Windows WASAPI loopback (`pyaudiowpatch`) and computes real-time bass, mids, highs, and beat strength via NumPy FFT.
- **Desktop & System Tray Controls**: Click the subtle 8-dot arrow on the right-middle edge of your desktop (or use the Windows System Tray icon) to switch themes, fonts (`Cormorant`, `Playfair`, `Clean Sans`, `Mono`), star & trail size (`0.5x – 2.5x`), Word/Phrase mode, sync offset, or Demo Mode.

---

## Quick Start (Windows 10 & 11)

### Option 1: Standalone `.exe` (No Python Required)
1. Download **`SpotifyWallpaperSync.exe`** from the [**v1.0.0 Release**](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/tag/v1.0.0).
2. Double-click `SpotifyWallpaperSync.exe` to open the preview window, or run:
   ```powershell
   .\SpotifyWallpaperSync.exe --wallpaper
   ```
   to attach directly behind your desktop icons.
3. Use the **System Tray icon** at any time to open **Wallpaper Settings (Live)**, switch to preview, detach, or **Quit & Restore Desktop**.

### Option 2: Run from Source
```bash
git clone https://github.com/HIDORAKAI002/spotify-wallpaper-sync.git
cd "spotify-wallpaper-sync"
pip install -r requirements.txt
python server.py --wallpaper
```
You can also double-click `Launch Preview Window.vbs` or `Launch As Live Desktop Wallpaper.vbs`, and run `Stop & Restore Desktop.bat` to stop and restore your desktop.

---

## Architecture

| File | Role |
| :--- | :--- |
| `server.py` | `aiohttp` HTTP + WebSocket server, `AppRunner` lifecycle, settings persistence (`settings.json`), 120ms media polling & 30 FPS state broadcast |
| `spotify_media.py` | WinRT GSMTC session tracker (prioritizes actively playing sessions), timeline drift anchoring, async Pillow median-cut album palette extraction |
| `lyrics_engine.py` | LRCLIB exact + fuzzy lyric fetcher, local JSON cache (`lyrics_cache.json`), multi-timestamp LRC parser with punctuation breath weights |
| `audio_analyzer.py` | Background-thread Windows WASAPI loopback capture + NumPy FFT band energy, spectral centroid, and beat detection |
| `wallpaper_host.py` | Windows 10 & Windows 11 24H2+ `Progman`/`WorkerW` layer resolver, borderless F11 attach/detach, `DesktopMouseBridge` click & hover forwarding |
| `tray_icon.py` | `pystray` Windows System Tray menu for live settings, preview, wallpaper attach/detach, and clean desktop restore |
| `static/` | 60 FPS HTML5 Canvas renderer (`wallpaper.js`), AMOLED UI & slide-out settings drawer (`index.html`, `styles.css`) |

---

## Building the `.exe` Yourself

```bash
pip install pyinstaller
pyinstaller --noconfirm --onefile --windowed --name SpotifyWallpaperSync ^
  --add-data "static;static" ^
  --collect-all winrt ^
  --hidden-import pyaudiowpatch ^
  --collect-binaries pyaudiowpatch ^
  --collect-submodules aiohttp ^
  --collect-submodules pystray ^
  server.py
```

---

## License

This project is licensed under the [MIT License](LICENSE) — anyone is free to use, modify, and distribute it.
