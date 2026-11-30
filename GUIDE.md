# Spotify Wallpaper Sync — Complete Setup & Feature Guide

Everything you need to install, customize, and master **Spotify Wallpaper Sync** on Windows 10 & 11.

---

## 1. Installation Options

### A. One-Click Installer (`installer/Setup.bat`)
1. Download or clone the repository, then open the `installer/` folder and double-click **`Setup.bat`**.
2. The installer automatically:
   - Installs `SpotifyWallpaperSync.exe` into `%LOCALAPPDATA%\SpotifyWallpaperSync\` (downloads the latest release from GitHub if `dist\SpotifyWallpaperSync.exe` isn't present locally).
   - Creates **Start Menu** shortcuts (`Spotify Wallpaper Sync`, `Spotify Wallpaper Sync (Live Wallpaper)`, and `Uninstall Spotify Wallpaper Sync`).
   - Optionally creates a **Desktop shortcut** and enables **Run on Windows startup**.

### B. Standalone `.exe`
1. Download `SpotifyWallpaperSync.exe` from [**Releases**](https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/latest).
2. Double-click to open the preview window, or run `SpotifyWallpaperSync.exe --wallpaper` to attach straight behind your desktop icons.

### C. Run from Source (Python 3.10+)
```bash
git clone https://github.com/HIDORAKAI002/spotify-wallpaper-sync.git
cd "spotify-wallpaper-sync"
pip install -r requirements.txt
python server.py --wallpaper
```

---

## 2. Accessing Settings (Works Both in Preview & Live Wallpaper)

- **Right-Edge Dotted Arrow (`·`)**: Hover near the right-middle edge of your desktop and click the 8-dot chevron to slide out the **Wallpaper Settings** drawer.
- **System Tray Icon**: Right-click the shooting-star icon in your Windows notification area and select **Wallpaper Settings (Live)** to open the drawer directly on your active wallpaper, or **Open Preview Window** to adjust settings in a normal window (all changes sync live).
- **Dismiss**: Press `Esc`, click the `×` button, or click anywhere outside the drawer on the desktop.

---

## 3. Themes (Album-Art Color Extraction)

The app reads the playing song's cover art via Windows Media Controls and extracts dominant + vibrant palette colors automatically:
- **Monochrome**: Pure `#000000` AMOLED black background with crisp white typography and trails.
- **Album Colors**: Deepened album-art background with a subtle radial glow, tinted Now Playing badge/EQ, and album-colored lyrics.
- **Black + Album Lyrics**: Pure `#000000` background paired with album-colored lyrics and a soft beat-reactive glow.

---

## 4. Visual Effects

Switch between 4 60-FPS Canvas effects from the **Visual Effect** grid in the settings drawer:
1. **Shooting Star** *(Default)*: Straight-line shooting star with a 4-point star head and a lingering fading light trail from word to word.
2. **Constellation**: Connects consecutive lyric positions with delicate fading starlight hairlines and glowing anchor nodes.
3. **Beat Pulse**: Expands audio-reactive concentric ripple rings whenever a word lands, paired with a minimal 28-bar horizon waveform along the bottom edge.
4. **Minimal Drift**: Pure editorial typography with zero trails—words gently drift upward with smooth fade-in and fade-out.

---

## 5. Typography, Sizing & Lyric Modes

- **Text Font**: Choose between **Cormorant** (editorial serif), **Playfair** (classic serif), **Clean Sans** (modern Windows UI), and **Mono** (monospace).
- **Star & Trail Size (`0.5x – 2.5x`)**: Scales the shooting-star head, trail thickness, constellation nodes, and beat-pulse rings.
- **Lyric Mode**:
  - **Word**: Pops each word across the screen with punctuation-aware breath pauses (commas, dashes, and sentence endings wait naturally).
  - **Phrase**: Displays full lyric lines at a time.
- **Sync Offset (`-100ms` / `+100ms`)**: Fine-tune timing if a track's LRC file is slightly early or late (saved automatically).
- **↻ Refetch**: Bypasses the local cache and re-fetches lyrics from [LRCLIB](https://lrclib.net/) if a song matched an off-timed version.
- **▶ Demo**: Plays a built-in 32-second demo loop with a cosmic palette so you can test themes and effects without playing music.

---

## 6. Windows Startup & Exclusive Wallpaper Mode

- **Run on Windows startup**: Adds/removes `SpotifyWallpaperSync.exe --wallpaper` under `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`.
- **Exclusive mode (stop other wallpapers)**: When enabled, automatically shuts down competing live-wallpaper engines (such as Wallpaper Engine, Lively Wallpaper, Sucrose, and DesktopHut) and prevents them from taking over `WorkerW` while Spotify Wallpaper Sync is active. Disable this toggle anytime to let other wallpaper apps run normally.

---

## 7. System Tray, Shortcuts & CLI Flags

### System Tray Menu
- **Open Preview Window** *(default click)*
- **Wallpaper Settings (Live)**
- **Set as Live Wallpaper**
- **Detach & Restore Desktop**
- **Quit & Restore Desktop** *(cleanly un-parents the wallpaper, repaints Windows desktop, and exits)*

### Keyboard Shortcuts (Preview Window)
- `H`: Toggle the bottom floating control dock.
- `Esc`: Close the settings drawer.

### CLI Flags
- `SpotifyWallpaperSync.exe` — Opens preview window.
- `SpotifyWallpaperSync.exe --wallpaper` — Attaches directly behind desktop icons in borderless F11 mode.
- `SpotifyWallpaperSync.exe --no-window` — Starts the backend server & tray icon without opening a browser window.

---

## 8. Data & Troubleshooting

- **Where settings & cache live**:
  - Packaged `.exe`: `%LOCALAPPDATA%\SpotifyWallpaperSync\` (`settings.json`, `lyrics_cache.json`, `wallpaper_debug.log`, `.browser_profile\`).
  - Running from source: Inside the project folder.
- **Lyrics say `NO LYRICS`**: LRCLIB does not have synced or plain lyrics for that track, or the YouTube video title includes extra tags. Try **↻ Refetch** or play the official track on Spotify.
- **Need to uninstall**: Run `Uninstall Spotify Wallpaper Sync` from the Start Menu (or `installer\Uninstall-SpotifyWallpaperSync.ps1`).
