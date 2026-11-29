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
    ):
        self._on_preview = on_preview
        self._on_wallpaper = on_wallpaper
        self._on_settings = on_settings
        self._on_detach = on_detach
        self._on_quit = on_quit
        self._icon: Optional["pystray.Icon"] = None
        self._thread: Optional[threading.Thread] = None

    def start(self):
        if not HAS_TRAY or self._icon is not None:
            return
        menu = pystray.Menu(
            pystray.MenuItem("Open Preview Window", lambda _i, _m: self._run_async(self._on_preview), default=True),
            pystray.MenuItem("Wallpaper Settings (Live)", lambda _i, _m: self._run_async(self._on_settings)),
            pystray.MenuItem("Set as Live Wallpaper", lambda _i, _m: self._run_async(self._on_wallpaper)),
            pystray.MenuItem("Detach & Restore Desktop", lambda _i, _m: self._run_async(self._on_detach)),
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
