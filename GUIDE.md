# Spotify Wallpaper Sync — Complete Setup & Feature Guide

Everything you need to install, customize, and master **Spotify Wallpaper Sync** on Windows 10 & 11.

---

## New visual and display controls

Open Wallpaper Settings to choose **Word**, **Phrase**, or **Chat** lyrics. Chat displays successive lines as alternating conversation bubbles styled to your active theme and typography. Visual options include text entrance (`Fade`, `Pop`, `Slide`), album artwork (`Off`, `Full Screen`, smooth `Moving Zoom`), `GTA Switch` track transitions, album-colored or RGB edge lighting, an audio-reactive visualizer, lyric-following camera movement, and keyword-based emoji.

Screen layout supports **Spanning**, **Art + Lyrics** (artwork on primary display, lyrics on secondary), **Lyrics on All**, and **Art on All**. The floating Media Island at the top center of the primary monitor reveals cover art, track details, current lyric line, and supported playback controls (`⏮`, `▶/❚❚`, `⏭`).

### Media Recognition & Resilient Fallback (Windows 10/11)
1. **Windows GSMTC (Primary)**: Millisecond-accurate timestamps and cover art via Windows Global System Media Transport Controls.
2. **Browser Bridge Extension *(Optional for Web Players)***: Load `extensions/chrome-media-bridge/` unpacked in `chrome://extensions` or `edge://extensions` for direct `navigator.mediaSession` timestamps if Windows `NPSMSvc` ever stalls.
3. **CoreAudio + Window Title + iTunes Fallback *(Automatic)***: Automatically engages when Windows `NPSMSvc` times out, reading playing titles from verified media apps/browsers and fetching 600x600 cover art + palette + track duration cleanly.

Exclusive mode closes competing wallpaper processes when enabled and rechecks every 30 seconds. Multi-monitor positioning, mixed DPI, and desktop interaction use DPI-aware primary monitor coordinates; use the preview window to fine-tune visual options anytime.

## 1. Installation Options

### A. 1-Line PowerShell Installer + `spotifysync` CLI *(Recommended)*
Open PowerShell and run:
```powershell
irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/installer/install.ps1 | iex
```
Update anytime with `spotifysync update`, or check diagnostics with `spotifysync --doctor`.

### B. Scoop *(2 Commands)*
```powershell
scoop bucket add spotifysync https://github.com/HIDORAKAI002/spotify-wallpaper-sync
scoop install spotify-wallpaper-sync
```

### C. Local Installer (`installer/Setup.bat`)
1. Download or clone the repository, then open the `installer/` folder and double-click **`Setup.bat`**.
2. Installs `SpotifyWallpaperSync.exe` into `%LOCALAPPDATA%\SpotifyWallpaperSync\`, adds **Start Menu** & **Desktop** shortcuts, registers `spotifysync`, and optionally enables Windows startup.

### D. Standalone `.exe` & Source (Python 3.10+)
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
- **Album Cover**: Blurred, darkened live song album cover behind your lyrics.

---

## 4. Visual Effects

Switch between 5 60-FPS Canvas effects from the **Visual Effect** grid in the settings drawer (or from the System Tray):
1. **Shooting Star** *(Default)*: Straight-line shooting star with a 4-point star head and a lingering fading light trail from word to word.
2. **Constellation**: Connects consecutive lyric positions with delicate fading starlight hairlines and glowing anchor nodes.
3. **Beat Pulse**: Expands audio-reactive concentric ripple rings whenever a word lands, paired with a minimal 28-bar horizon waveform along the bottom edge.
4. **Minimal Drift**: Pure editorial typography with zero trails—words gently drift upward with smooth fade-in and fade-out.
5. **ASCII Rain**: Subtle monochrome/album-tinted falling ASCII characters (`. : · ∶ ✦ + *`) reactive to system audio highs and energy.

---

## 5. Typography, Sizing, Overlays & Lyric Modes

- **Text Font**: Choose between **Cormorant** (editorial serif), **Playfair** (classic serif), **Clean Sans** (modern Windows UI), and **Mono** (monospace).
- **Star & Trail Size (`0.5x – 2.5x`)**: Scales the shooting-star head, trail thickness, constellation nodes, and beat-pulse rings.
- **Desktop Clock Overlay**: Minimal monospace `HH:MM · DAY DD` overlay in the top-left corner.
- **ASCII Telemetry HUD**: Live `[mm:ss/mm:ss] [B:.. M:.. H:..] [60fps]` micro-readout along the bottom.
- **Lyric Mode**:
  - **Word**: Pops each word across the screen with punctuation-aware breath pauses (commas, dashes, and sentence endings wait naturally).
  - **Phrase**: Displays full lyric lines at a time.
- **Per-Track Sync Offset (`-100ms` / `+100ms`)**: Fine-tune timing if a track's LRC file is slightly early or late. Offsets are saved **per track** automatically in `settings.json`.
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

### Keyboard Shortcuts & ASCII Command Palette (Preview Window)
- `/` or `Ctrl+K`: Open the **ASCII Command Palette** (`theme [monochrome|album_full|album_lyrics|album_cover]`, `effect [shooting_star|constellation|beat_pulse|minimal_drift|ascii_matrix]`, `font`, `mode [word|line|chat]`, `gta`, `offset -100`, `clock`, `hud`, `demo`, `refetch`, `wallpaper`, `detach`).
- `T`: Cycle Theme (`Monochrome` → `Album Colors` → `Black + Album Lyrics` → `Album Cover`).
- `E`: Cycle Visual Effect (`Shooting Star` → `Constellation` → `Beat Pulse` → `Minimal Drift` → `ASCII Rain`).
- `M`: Cycle Display Mode (`Word` → `Phrase` → `Chat`).
- `C`: Toggle Desktop Clock overlay.
- `[` / `]`: Nudge per-track sync offset `-50ms` / `+50ms`.
- `Space`: Toggle Demo Mode.
- `H`: Toggle the bottom floating control dock.
- `Esc`: Close the settings drawer or command palette.

### CLI Flags & Self-Diagnostics
- `SpotifyWallpaperSync.exe` — Opens preview window.
- `SpotifyWallpaperSync.exe --wallpaper` — Attaches directly behind desktop icons (borderless desktop surface, no F11 fullscreen prompt).
- `SpotifyWallpaperSync.exe --no-window` — Starts the backend server & tray icon without opening a browser window.
- `SpotifyWallpaperSync.exe --theme <monochrome|album_full|album_lyrics|album_cover>` — Launch with a specific theme.
- `SpotifyWallpaperSync.exe --effect <shooting_star|constellation|beat_pulse|minimal_drift|ascii_matrix>` — Launch with a specific visual effect.
- `SpotifyWallpaperSync.exe --install-plugin rgb-strip` — Install & enable the RGB Strip Light Sync plugin locally (`spotifysync install-plugin rgb-strip`).
- `SpotifyWallpaperSync.exe --version` — Prints the installed version (`1.1.0`).
- `SpotifyWallpaperSync.exe --status` — Prints live JSON state from the running instance.
- `SpotifyWallpaperSync.exe --detach` — Detaches the active wallpaper without stopping the server.
- `SpotifyWallpaperSync.exe --quit` — Cleanly shuts down the running instance and restores the desktop.
- `SpotifyWallpaperSync.exe --doctor` — Runs an ASCII self-diagnostic check across WinRT GSMTC, Pillow, WASAPI audio, Tray, Browser, and Desktop Layer.

### Plugins Side Panel & 1-Line Install
- Open the live settings drawer (right-edge dotted arrow `⋮`) → **Plugins** tab to enable **RGB Strip Light Sync**, scan BLE controllers (`MELK-OA`, `ELK-BLEDOM`, `Triones`, `MagicHome`), toggle live Edge Lighting + Spotify volume sync, and pick RGB/GRB color order.
- Or install from PowerShell in one command:
  ```powershell
  irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/plugins/install-rgb-strip.ps1 | iex
  ```
- See [plugins/README.md](plugins/README.md) for compatible hardware protocols and pairing tips.

---

## 8. Data & Troubleshooting

- **Where settings & cache live**:
  - Packaged `.exe`: `%LOCALAPPDATA%\SpotifyWallpaperSync\` (`settings.json`, `lyrics_cache.json`, `wallpaper_debug.log`, `.browser_profile\`).
  - Running from source: Inside the project folder.
- **Lyrics say `NO LYRICS`**: LRCLIB does not have synced or plain lyrics for that track, or the YouTube video title includes extra tags. Try **↻ Refetch** or play the official track on Spotify.
- **Need to uninstall**: Run `Uninstall Spotify Wallpaper Sync` from the Start Menu (or `installer\Uninstall-SpotifyWallpaperSync.ps1`).
