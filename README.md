# Spotify Wallpaper Sync

Live synced Spotify lyrics, shooting-star typography, and real-time WASAPI audio-reactive visuals embedded directly behind your Windows 10/11 desktop icons.

## Features
- **Live Lyrics Sync**: Reads active track & millisecond-accurate timeline directly from Windows Media Controls (GSMTC) and fetches synced LRC lyrics from LRCLIB.
- **Album Art Color Extraction & Themes**:
  - **Monochrome**: Pure `#000000` AMOLED black with crisp white typography.
  - **Album Colors**: Extracts dominant & vibrant colors from the playing track's album art for background, foreground, and lyrics.
  - **Black + Album Lyrics**: Pure black background with album-colored lyrics and beat-reactive glow.
- **Shooting-Star Typography**: Word-by-word or phrase mode with collision-avoiding screen placement and fading light trails.
- **WASAPI Loopback Audio**: Zero-microphone system audio FFT for real-time EQ and beat-reactive bloom.
- **Fullscreen Auto-Pause**: Automatically pauses rendering when a fullscreen app or game is active to save GPU and battery.
- **Minimal Settings Drawer**: Click the 8-dot ASCII arrow on the right-middle edge of the screen to switch themes, lyric mode, sync offset, and wallpaper attachment.

## Quick Start (Windows 10 / 11)

### Option 1: Standalone `.exe` (Recommended)
Download `SpotifyWallpaperSync.exe` from the [Releases](../../releases) page and run:
- `SpotifyWallpaperSync.exe --wallpaper` to attach directly behind your desktop icons, or
- `SpotifyWallpaperSync.exe` to open the preview window.

### Option 2: Run from Source
```bash
pip install -r requirements.txt
python server.py --wallpaper
```
Or double-click `Launch Preview Window.vbs` / `Launch As Live Desktop Wallpaper.vbs`. To stop and restore your desktop, run `Stop & Restore Desktop.bat`.

## Building the `.exe`
```bash
pip install pyinstaller
pyinstaller --noconfirm --onefile --windowed --name SpotifyWallpaperSync --add-data "static;static" --collect-all winrt --hidden-import pyaudiowpatch --collect-binaries pyaudiowpatch --collect-submodules aiohttp server.py
```
