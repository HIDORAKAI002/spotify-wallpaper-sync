import os
import threading
from typing import Callable, Optional

try:
    import pystray
    from PIL import Image, ImageDraw
    HAS_TRAY = True
except Exception:
    pystray = None
    Image = None
    ImageDraw = None
    HAS_TRAY = False


def _build_tray_image():
    img = Image.new("RGBA", (64, 64), (0, 0, 0, 255))
    draw = ImageDraw.Draw(img)
    # Subtle rounded border
    draw.rounded_rectangle([2, 2, 61, 61], radius=14, outline=(255, 255, 255, 70), width=2)
    # 4-point shooting star + diagonal trail
    draw.line([(14, 48), (40, 22)], fill=(255, 255, 255, 200), width=3)
    draw.polygon([(40, 10), (43, 19), (52, 22), (43, 25), (40, 34), (37, 25), (28, 22), (37, 19)], fill=(255, 255, 255, 255))
    return img


class WallpaperTray:
    def __init__(
        self,
        on_preview: Callable[[], None],
        on_wallpaper: Callable[[], None],
        on_settings: Callable[[], None],
        on_detach: Callable[[], None],
        on_quit: Callable[[], None],
        on_set_theme: Optional[Callable[[str], None]] = None,
        on_set_effect: Optional[Callable[[str], None]] = None,
        on_update: Optional[Callable[[], None]] = None,
        on_strip_toggle: Optional[Callable[[], None]] = None,
    ):
        self._on_preview = on_preview
        self._on_wallpaper = on_wallpaper
        self._on_settings = on_settings
        self._on_detach = on_detach
        self._on_quit = on_quit
        self._on_set_theme = on_set_theme
        self._on_set_effect = on_set_effect
        self._on_update = on_update
        self._on_strip_toggle = on_strip_toggle
        self._update_version = ""
        self._update_available = False
        self._strip_enabled = False
        self._strip_connected = False
        self._strip_name = ""
        self._icon: Optional["pystray.Icon"] = None
        self._thread: Optional[threading.Thread] = None

    def set_strip_status(self, enabled: bool, connected: bool, name: str = ""):
        changed = (
            self._strip_enabled != bool(enabled)
            or self._strip_connected != bool(connected)
            or self._strip_name != (name or "")
        )
        self._strip_enabled = bool(enabled)
        self._strip_connected = bool(connected)
        self._strip_name = name or ""
        if changed and self._icon is not None:
            try:
                self._icon.update_menu()
            except Exception:
                pass

    def set_update_info(self, latest_version: str, available: bool):
        changed = (self._update_version != (latest_version or "")) or (self._update_available != bool(available))
        self._update_version = latest_version or ""
        self._update_available = bool(available and self._update_version)
        if changed and self._icon is not None:
            try:
                self._icon.update_menu()
            except Exception:
                pass

    def start(self):
        if not HAS_TRAY or self._icon is not None:
            return
        theme_menu = pystray.Menu(
            pystray.MenuItem("Monochrome", lambda _i, _m: self._run_async(lambda: self._on_set_theme and self._on_set_theme("monochrome"))),
            pystray.MenuItem("Album Colors", lambda _i, _m: self._run_async(lambda: self._on_set_theme and self._on_set_theme("album_full"))),
            pystray.MenuItem("Black + Album Lyrics", lambda _i, _m: self._run_async(lambda: self._on_set_theme and self._on_set_theme("album_lyrics"))),
            pystray.MenuItem("Album Cover", lambda _i, _m: self._run_async(lambda: self._on_set_theme and self._on_set_theme("album_cover"))),
        )
        effect_menu = pystray.Menu(
            pystray.MenuItem("Shooting Star", lambda _i, _m: self._run_async(lambda: self._on_set_effect and self._on_set_effect("shooting_star"))),
            pystray.MenuItem("Constellation", lambda _i, _m: self._run_async(lambda: self._on_set_effect and self._on_set_effect("constellation"))),
            pystray.MenuItem("Beat Pulse", lambda _i, _m: self._run_async(lambda: self._on_set_effect and self._on_set_effect("beat_pulse"))),
            pystray.MenuItem("Minimal Drift", lambda _i, _m: self._run_async(lambda: self._on_set_effect and self._on_set_effect("minimal_drift"))),
            pystray.MenuItem("ASCII Rain", lambda _i, _m: self._run_async(lambda: self._on_set_effect and self._on_set_effect("ascii_matrix"))),
        )
        menu = pystray.Menu(
            pystray.MenuItem("Open Preview Window", lambda _i, _m: self._run_async(self._on_preview), default=True),
            pystray.MenuItem("Wallpaper Settings (Live)", lambda _i, _m: self._run_async(self._on_settings)),
            pystray.MenuItem("Theme", theme_menu),
            pystray.MenuItem("Visual Effect", effect_menu),
            pystray.MenuItem("Set as Live Wallpaper", lambda _i, _m: self._run_async(self._on_wallpaper)),
            pystray.MenuItem("Detach & Restore Desktop", lambda _i, _m: self._run_async(self._on_detach)),
            pystray.MenuItem(
                lambda _item: (
                    f"RGB Strip: Syncing ({self._strip_name})"
                    if self._strip_enabled and self._strip_connected and self._strip_name
                    else ("RGB Strip: Waiting for Device" if self._strip_enabled else "RGB Strip: Off")
                ),
                lambda _i, _m: self._run_async(lambda: self._on_strip_toggle and self._on_strip_toggle()),
                checked=lambda _item: self._strip_enabled,
            ),
            pystray.MenuItem(
                lambda _item: f"Update to v{self._update_version}" if self._update_version else "Update Available",
                lambda _i, _m: self._run_async(lambda: self._on_update and self._on_update()),
                visible=lambda _item: self._update_available,
            ),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Quit & Restore Desktop", lambda _i, _m: self._run_async(self._quit)),
        )
        self._icon = pystray.Icon("SpotifyWallpaperSync", _build_tray_image(), "Spotify Wallpaper Sync", menu)
        self._thread = threading.Thread(target=self._icon.run, daemon=True)
        self._thread.start()

    def _run_async(self, fn: Callable[[], None]):
        threading.Thread(target=fn, daemon=True).start()

    def _quit(self):
        self.stop()
        try:
            self._on_quit()
        except Exception:
            pass

    def stop(self):
        if self._icon is not None:
            try:
                self._icon.stop()
            except Exception:
                pass
            self._icon = None
