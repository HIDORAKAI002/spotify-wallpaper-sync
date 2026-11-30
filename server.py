import asyncio
import json
import os
import socket
import sys
import threading
import time
import urllib.request
from pathlib import Path
from aiohttp import web

from spotify_media import SpotifyMediaTracker
from lyrics_engine import LyricsEngine, build_demo_lyrics
from audio_analyzer import AudioToneAnalyzer
from wallpaper_host import (
    WindowsWallpaperHost,
    DesktopMouseBridge,
    is_fullscreen_app_active,
    set_run_on_startup,
    is_run_on_startup_enabled,
    kill_competing_wallpapers,
)
from tray_icon import WallpaperTray

BUNDLE_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
if getattr(sys, "frozen", False):
    DATA_DIR = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "SpotifyWallpaperSync"
    DATA_DIR.mkdir(parents=True, exist_ok=True)
else:
    DATA_DIR = Path(__file__).resolve().parent

STATIC_DIR = BUNDLE_DIR / "static"
SETTINGS_PATH = DATA_DIR / "settings.json"
PORT = 8787
VALID_THEMES = {"monochrome", "album_full", "album_lyrics", "album_cover"}
VALID_FONTS = {"cormorant", "playfair", "sans", "mono"}
VALID_EFFECTS = {"shooting_star", "constellation", "beat_pulse", "minimal_drift", "ascii_matrix"}


def _attach_parent_console():
    """Allows Windows GUI (--windowed) EXEs to print CLI output to the calling terminal."""
    if sys.platform != "win32":
        return
    try:
        import ctypes
        k32 = ctypes.windll.kernel32
        if k32.AttachConsole(-1):
            sys.stdout = open("CONOUT$", "w", encoding="utf-8", buffering=1)
            sys.stderr = open("CONOUT$", "w", encoding="utf-8", buffering=1)
    except Exception:
        pass
DEMO_PALETTE = {
    "bg": "#0b091a",
    "fg": "#ebe8ff",
    "lyrics": "#a992ff",
    "accent": "#7c5cff",
    "rgb": [169, 146, 255],
}


class WallpaperSyncServer:
    def __init__(self):
        self.media = SpotifyMediaTracker()
        self.lyrics = LyricsEngine()
        self.audio = AudioToneAnalyzer()
        self.host = WindowsWallpaperHost()
        self.mouse_bridge = DesktopMouseBridge()
        self.ws_clients: set[web.WebSocketResponse] = set()

        self.current_track_id: str = ""
        self.current_lyrics: dict = {"status": "idle", "lines": [], "words": []}
        self.demo_mode: bool = False
        self.demo_start_ts: float = time.monotonic()
        self.demo_lyrics: dict = build_demo_lyrics()
        self.sync_offset_ms: int = 0
        self.track_offsets: dict[str, int] = {}
        self.theme: str = "monochrome"
        self.font_family: str = "cormorant"
        self.effect_style: str = "shooting_star"
        self.star_scale: float = 1.0
        self.display_mode: str = "word"
        self.show_clock: bool = False
        self.show_hud: bool = True
        self.auto_pause_fullscreen: bool = False
        self.paused_for_fullscreen: bool = False
        self.run_on_startup: bool = is_run_on_startup_enabled()
        self.exclusive_wallpaper_mode: bool = False
        self._lyrics_task: asyncio.Task | None = None
        self._stop_event: asyncio.Event | None = None
        self._loop: asyncio.AbstractEventLoop | None = None
        self._last_near_arrow: bool = False
        self._load_settings()

    def _load_settings(self):
        if SETTINGS_PATH.exists():
            try:
                data = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
                if data.get("theme") in VALID_THEMES:
                    self.theme = data["theme"]
                if data.get("font_family") in VALID_FONTS:
                    self.font_family = data["font_family"]
                if data.get("effect_style") in VALID_EFFECTS:
                    self.effect_style = data["effect_style"]
                if data.get("display_mode") in {"word", "line"}:
                    self.display_mode = data["display_mode"]
                try:
                    if data.get("star_scale") is not None:
                        self.star_scale = max(0.5, min(2.5, float(data["star_scale"])))
                except (TypeError, ValueError):
                    pass
                try:
                    if data.get("sync_offset_ms") is not None:
                        self.sync_offset_ms = int(data["sync_offset_ms"])
                except (TypeError, ValueError):
                    pass
                if "auto_pause_fullscreen" in data:
                    self.auto_pause_fullscreen = bool(data["auto_pause_fullscreen"])
                if "show_clock" in data:
                    self.show_clock = bool(data["show_clock"])
                if "show_hud" in data:
                    self.show_hud = bool(data["show_hud"])
                if isinstance(data.get("track_offsets"), dict):
                    self.track_offsets = {
                        str(k): int(v) for k, v in data["track_offsets"].items()
                        if isinstance(v, (int, float))
                    }
                if "exclusive_wallpaper_mode" in data:
                    self.exclusive_wallpaper_mode = bool(data["exclusive_wallpaper_mode"])
                if "run_on_startup" in data:
                    self.run_on_startup = bool(data["run_on_startup"])
                    set_run_on_startup(self.run_on_startup)
            except Exception:
                pass

    def _save_settings(self):
        try:
            tmp = SETTINGS_PATH.with_suffix(".tmp")
            tmp.write_text(
                json.dumps({
                    "theme": self.theme,
                    "font_family": self.font_family,
                    "effect_style": self.effect_style,
                    "star_scale": self.star_scale,
                    "display_mode": self.display_mode,
                    "sync_offset_ms": self.sync_offset_ms,
                    "track_offsets": self.track_offsets,
                    "show_clock": self.show_clock,
                    "show_hud": self.show_hud,
                    "auto_pause_fullscreen": self.auto_pause_fullscreen,
                    "exclusive_wallpaper_mode": self.exclusive_wallpaper_mode,
                    "run_on_startup": self.run_on_startup,
                }, indent=2),
                encoding="utf-8",
            )
            os.replace(tmp, SETTINGS_PATH)
        except Exception:
            pass

    async def broadcast(self, msg: dict):
        if not self.ws_clients:
            return
        raw = json.dumps(msg)
        clients = list(self.ws_clients)
        results = await asyncio.gather(*(ws.send_str(raw) for ws in clients), return_exceptions=True)
        for ws, res in zip(clients, results):
            if isinstance(res, Exception):
                self.ws_clients.discard(ws)

    def _active_payload(self) -> dict:
        if self.demo_mode:
            pos = (time.monotonic() - self.demo_start_ts) % 32.0
            track = {
                "track_id": "demo::fox",
                "title": "Demo: Shooting Star Lyrics",
                "artist": "Spotify Wallpaper Sync",
                "album": "Live Preview",
                "is_playing": True,
                "position_sec": round(pos, 3),
                "duration_sec": 32.0,
                "palette": DEMO_PALETTE,
            }
            lyr = self.demo_lyrics
            lyr_status = "synced"
        else:
            track = self.media.snapshot()
            lyr = self.current_lyrics
            lyr_status = lyr.get("status", "idle")
        return {
            "track": track,
            "lyrics_status": lyr_status,
            "lyrics_track_id": "demo::fox" if self.demo_mode else self.current_track_id,
            "sync_offset_ms": self.track_offsets.get(self.current_track_id, self.sync_offset_ms) if (not self.demo_mode and self.current_track_id) else self.sync_offset_ms,
            "demo_mode": self.demo_mode,
            "wallpaper_attached": self.host.is_attached,
            "theme": self.theme,
            "font_family": self.font_family,
            "effect_style": self.effect_style,
            "star_scale": self.star_scale,
            "display_mode": self.display_mode,
            "show_clock": self.show_clock,
            "show_hud": self.show_hud,
            "auto_pause_fullscreen": self.auto_pause_fullscreen,
            "paused_for_fullscreen": self.paused_for_fullscreen,
            "run_on_startup": self.run_on_startup,
            "exclusive_wallpaper_mode": self.exclusive_wallpaper_mode,
            "audio": self.audio.snapshot(),
        }

    async def media_and_telemetry_loop(self):
        last_media_poll = 0.0
        last_exclusive_check = 0.0
        last_fs_check = 0.0
        loop = asyncio.get_running_loop()
        if self.exclusive_wallpaper_mode:
            await loop.run_in_executor(None, kill_competing_wallpapers)
        while True:
            try:
                now = time.monotonic()
                if self.exclusive_wallpaper_mode and (now - last_exclusive_check >= 2.5):
                    last_exclusive_check = now
                    await loop.run_in_executor(None, kill_competing_wallpapers)
                if self.auto_pause_fullscreen and (now - last_fs_check >= 1.0):
                    last_fs_check = now
                    self.paused_for_fullscreen = await loop.run_in_executor(
                        None, is_fullscreen_app_active, self.host.attached_hwnd, self.host.own_pids
                    )
                elif not self.auto_pause_fullscreen:
                    self.paused_for_fullscreen = False

                if now - last_media_poll >= 0.12:
                    last_media_poll = now
                    try:
                        snap = await asyncio.wait_for(self.media.poll(), timeout=3.5)
                    except asyncio.TimeoutError:
                        snap = self.media.snapshot()
                    tid = snap.get("track_id", "")
                    if not tid and self.current_track_id:
                        self.current_track_id = ""
                        self.current_lyrics = {"status": "idle", "lines": [], "words": []}
                        if self._lyrics_task and not self._lyrics_task.done():
                            self._lyrics_task.cancel()
                        if not self.demo_mode:
                            await self.broadcast({"type": "lyrics", "track_id": "", "data": self.current_lyrics})
                    elif tid and tid != self.current_track_id:
                        self.current_track_id = tid
                        self.current_lyrics = {"status": "loading", "lines": [], "words": []}
                        if not self.demo_mode:
                            await self.broadcast({"type": "lyrics", "track_id": tid, "data": self.current_lyrics})
                        if self._lyrics_task and not self._lyrics_task.done():
                            self._lyrics_task.cancel()
                        self._lyrics_task = asyncio.create_task(self._fetch_and_broadcast_lyrics(tid, snap))

                if self.ws_clients:
                    if self.host.is_attached and not self.paused_for_fullscreen:
                        mouse = await loop.run_in_executor(None, self.mouse_bridge.poll, self.host.attached_hwnd)
                        near = bool(mouse["on_desktop"] and mouse["near_arrow"])
                        if (mouse["on_desktop"] and mouse["clicked"]) or near or self._last_near_arrow:
                            await self.broadcast({"type": "desktop_mouse", "data": mouse})
                        self._last_near_arrow = near
                    elif self._last_near_arrow:
                        self._last_near_arrow = False
                        await self.broadcast({"type": "desktop_mouse", "data": {"on_desktop": False, "clicked": False, "x": 0, "y": 0, "near_arrow": False}})
                    await self.broadcast({"type": "tick", "data": self._active_payload()})
                await asyncio.sleep(0.45 if self.paused_for_fullscreen else 0.033)  # ~30 FPS (throttled when paused)
            except asyncio.CancelledError:
                break
            except Exception:
                await asyncio.sleep(0.2)

    async def _fetch_and_broadcast_lyrics(self, tid: str, snap: dict, bypass_cache: bool = False):
        try:
            fetched = await self.lyrics.fetch_lyrics(
                snap["title"], snap["artist"], snap["album"], snap["duration_sec"], bypass_cache=bypass_cache
            )
            if tid == self.current_track_id:
                self.current_lyrics = fetched
                if not self.demo_mode:
                    await self.broadcast({"type": "lyrics", "track_id": tid, "data": fetched})
        except asyncio.CancelledError:
            pass


app_state: WallpaperSyncServer | None = None


def get_app_state() -> WallpaperSyncServer:
    global app_state
    if app_state is None:
        app_state = WallpaperSyncServer()
    return app_state


async def index_handler(_req):
    return web.FileResponse(STATIC_DIR / "index.html")


async def ws_handler(req):
    ws = web.WebSocketResponse()
    await ws.prepare(req)
    app_state.ws_clients.add(ws)
    try:
        # Send initial state + lyrics immediately
        lyr = app_state.demo_lyrics if app_state.demo_mode else app_state.current_lyrics
        tid = "demo::fox" if app_state.demo_mode else app_state.current_track_id
        await ws.send_str(json.dumps({"type": "lyrics", "track_id": tid, "data": lyr}))
        await ws.send_str(json.dumps({"type": "tick", "data": app_state._active_payload()}))
        async for msg in ws:
            if msg.type != web.WSMsgType.TEXT:
                continue
            try:
                data = json.loads(msg.data)
            except Exception:
                continue
            if not isinstance(data, dict):
                continue
            act = data.get("action")
            if act == "toggle_demo":
                app_state.demo_mode = bool(data.get("enabled", not app_state.demo_mode))
                app_state.demo_start_ts = time.monotonic()
                lyr2 = app_state.demo_lyrics if app_state.demo_mode else app_state.current_lyrics
                tid2 = "demo::fox" if app_state.demo_mode else app_state.current_track_id
                await app_state.broadcast({"type": "lyrics", "track_id": tid2, "data": lyr2})
            elif act == "set_offset":
                try:
                    val = int(data.get("offset_ms", 0))
                except (TypeError, ValueError):
                    continue
                if not app_state.demo_mode and app_state.current_track_id:
                    app_state.track_offsets[app_state.current_track_id] = val
                else:
                    app_state.sync_offset_ms = val
                app_state._save_settings()
                await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "set_clock":
                app_state.show_clock = bool(data.get("enabled", not app_state.show_clock))
                app_state._save_settings()
                await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "set_hud":
                app_state.show_hud = bool(data.get("enabled", not app_state.show_hud))
                app_state._save_settings()
                await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "set_theme":
                t = str(data.get("theme", "monochrome"))
                if t in VALID_THEMES:
                    app_state.theme = t
                    app_state._save_settings()
                    await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "set_font":
                f = str(data.get("font_family", "cormorant"))
                if f in VALID_FONTS:
                    app_state.font_family = f
                    app_state._save_settings()
                    await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "set_effect":
                ef = str(data.get("effect_style", "shooting_star"))
                if ef in VALID_EFFECTS:
                    app_state.effect_style = ef
                    app_state._save_settings()
                    await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "refetch_lyrics":
                snap = app_state.media.snapshot()
                tid = snap.get("track_id", "")
                if tid and not app_state.demo_mode:
                    app_state.current_lyrics = {"status": "loading", "lines": [], "words": []}
                    await app_state.broadcast({"type": "lyrics", "track_id": tid, "data": app_state.current_lyrics})
                    await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
                    if app_state._lyrics_task and not app_state._lyrics_task.done():
                        app_state._lyrics_task.cancel()
                    app_state._lyrics_task = asyncio.create_task(
                        app_state._fetch_and_broadcast_lyrics(tid, snap, bypass_cache=True)
                    )
            elif act == "set_star_scale":
                try:
                    app_state.star_scale = max(0.5, min(2.5, float(data.get("star_scale", 1.0))))
                except (TypeError, ValueError):
                    continue
                app_state._save_settings()
                await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "set_display_mode":
                m = str(data.get("display_mode", "word"))
                if m in {"word", "line"}:
                    app_state.display_mode = m
                    app_state._save_settings()
                    await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "get_lyrics":
                lyr_now = app_state.demo_lyrics if app_state.demo_mode else app_state.current_lyrics
                tid_now = "demo::fox" if app_state.demo_mode else app_state.current_track_id
                await ws.send_str(json.dumps({"type": "lyrics", "track_id": tid_now, "data": lyr_now}))
            elif act == "set_auto_pause":
                app_state.auto_pause_fullscreen = bool(data.get("enabled", True))
                if not app_state.auto_pause_fullscreen:
                    app_state.paused_for_fullscreen = False
                app_state._save_settings()
                await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "set_startup":
                enabled = bool(data.get("enabled", False))
                app_state.run_on_startup = enabled
                set_run_on_startup(enabled)
                app_state._save_settings()
                await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "set_exclusive":
                enabled = bool(data.get("enabled", False))
                app_state.exclusive_wallpaper_mode = enabled
                if enabled:
                    kill_competing_wallpapers()
                app_state._save_settings()
                await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
    finally:
        app_state.ws_clients.discard(ws)
    return ws


async def api_attach(_req):
    url = f"http://127.0.0.1:{PORT}?wallpaper=1"
    res = await asyncio.get_running_loop().run_in_executor(
        None, app_state.host.attach_existing, "SWS::WallpaperLayer", 8.0, url
    )
    return web.json_response(res)


async def api_launch(req):
    try:
        body = await req.json()
    except Exception:
        body = {}
    wallpaper_mode = bool(body.get("wallpaper", False))
    url = f"http://127.0.0.1:{PORT}" + ("?wallpaper=1" if wallpaper_mode else "")
    res = await asyncio.get_running_loop().run_in_executor(
        None, app_state.host.launch_window, url, wallpaper_mode
    )
    return web.json_response(res)


async def api_detach(_req):
    res = await asyncio.get_running_loop().run_in_executor(None, app_state.host.detach)
    return web.json_response(res)


async def api_state(_req):
    return web.json_response(app_state._active_payload())


async def api_thumbnail(_req):
    raw = app_state.media.thumbnail_bytes
    if not raw or app_state.media.thumbnail_track_id != app_state.media.track_id:
        return web.Response(status=404, text="No thumbnail")
    ctype = "image/png" if raw[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
    return web.Response(body=raw, content_type=ctype, headers={"Cache-Control": "no-store"})


async def api_shutdown(_req):
    if app_state and app_state._stop_event is not None:
        app_state._stop_event.set()
    return web.json_response({"ok": True})


async def on_startup(app):
    st = get_app_state()
    st._loop = asyncio.get_running_loop()
    st.audio.start()
    app["loop_task"] = asyncio.create_task(st.media_and_telemetry_loop())

    def _quit_all():
        st.audio.stop()
        st.host.detach()
        if st._loop and st._stop_event:
            st._loop.call_soon_threadsafe(st._stop_event.set)
        t = threading.Timer(3.0, lambda: os._exit(0))
        t.daemon = True
        t.start()

    def _open_live_settings():
        if st._loop:
            asyncio.run_coroutine_threadsafe(st.broadcast({"type": "open_settings"}), st._loop)

    def _tray_set_theme(t: str):
        if t in VALID_THEMES:
            st.theme = t
            st._save_settings()
            if st._loop:
                asyncio.run_coroutine_threadsafe(
                    st.broadcast({"type": "tick", "data": st._active_payload()}),
                    st._loop,
                )

    def _tray_set_effect(ef: str):
        if ef in VALID_EFFECTS:
            st.effect_style = ef
            st._save_settings()
            if st._loop:
                asyncio.run_coroutine_threadsafe(
                    st.broadcast({"type": "tick", "data": st._active_payload()}),
                    st._loop,
                )

    tray = WallpaperTray(
        on_preview=lambda: st.host.launch_window(f"http://127.0.0.1:{PORT}", wallpaper_mode=False),
        on_wallpaper=lambda: st.host.launch_window(f"http://127.0.0.1:{PORT}?wallpaper=1", wallpaper_mode=True),
        on_settings=_open_live_settings,
        on_detach=st.host.detach,
        on_quit=_quit_all,
        on_set_theme=_tray_set_theme,
        on_set_effect=_tray_set_effect,
    )
    tray.start()
    app["tray"] = tray


async def on_shutdown(app):
    """Close open WebSockets first so aiohttp doesn't stall 60s waiting in cleanup."""
    st = get_app_state()
    tray = app.get("tray")
    if tray:
        tray.stop()
    for ws in list(st.ws_clients):
        try:
            await ws.close()
        except Exception:
            pass
    st.ws_clients.clear()
    t = app.get("loop_task")
    if t and not t.done():
        t.cancel()
        try:
            await t
        except asyncio.CancelledError:
            pass
    if st._lyrics_task and not st._lyrics_task.done():
        st._lyrics_task.cancel()
    st.audio.stop()
    loop = asyncio.get_running_loop()
    await loop.run_in_executor(None, st.host.detach)
    st.host.close_preview()


def create_app():
    get_app_state()
    app = web.Application()
    app.on_startup.append(on_startup)
    app.on_shutdown.append(on_shutdown)
    app.router.add_get("/", index_handler)
    app.router.add_get("/ws", ws_handler)
    app.router.add_get("/api/state", api_state)
    app.router.add_get("/api/thumbnail", api_thumbnail)
    app.router.add_post("/api/wallpaper/attach", api_attach)
    app.router.add_post("/api/wallpaper/detach", api_detach)
    app.router.add_post("/api/wallpaper/launch", api_launch)
    app.router.add_post("/api/shutdown", api_shutdown)
    app.router.add_static("/static", STATIC_DIR)
    return app


def _stop_existing_instance():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.4)
        if s.connect_ex(("127.0.0.1", PORT)) != 0:
            return
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/shutdown", data=b"{}", method="POST")
        urllib.request.urlopen(req, timeout=2.0).read()
    except Exception:
        pass
    # Wait up to 2.5s for previous instance to close WebSockets & release port
    for _ in range(25):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.15)
            if s.connect_ex(("127.0.0.1", PORT)) != 0:
                return
        time.sleep(0.1)
    # Fallback: terminate ONLY verified SpotifyWallpaperSync / Python server owning PORT
    try:
        import subprocess
        subprocess.run(
            [
                "powershell", "-NoProfile", "-Command",
                f"$c = Get-NetTCPConnection -LocalPort {PORT} -State Listen -ErrorAction SilentlyContinue; "
                "if ($c) { foreach ($row in $c) { $p = Get-Process -Id $row.OwningProcess -ErrorAction SilentlyContinue; "
                "if ($p -and $p.ProcessName -match 'SpotifyWallpaperSync|python') { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } } }",
            ],
            creationflags=0x08000000,
            timeout=4,
        )
        time.sleep(0.3)
    except Exception:
        pass


async def _serve(url: str, wallpaper_arg: bool, no_window: bool):
    st = get_app_state()
    st._stop_event = asyncio.Event()
    runner = web.AppRunner(create_app())
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", PORT)
    await site.start()

    if not no_window:
        t = threading.Timer(0.9, st.host.launch_window, args=(url, wallpaper_arg))
        t.daemon = True
        t.start()

    try:
        await st._stop_event.wait()
    finally:
        await runner.cleanup()


def _run_doctor():
    from spotify_media import HAS_GSMTC, HAS_PIL
    from audio_analyzer import HAS_AUDIO
    from tray_icon import HAS_TRAY
    from wallpaper_host import _find_browser_exe, _find_desktop_layer

    browser = _find_browser_exe()
    parent_hwnd, _ = _find_desktop_layer()
    checks = [
        ("WinRT GSMTC", HAS_GSMTC, "Windows media tracking"),
        ("Pillow (PIL)", HAS_PIL, "Album-art color extraction"),
        ("WASAPI Audio", HAS_AUDIO, "pyaudiowpatch loopback FFT"),
        ("System Tray", HAS_TRAY, "pystray notification icon"),
        ("App Browser", bool(browser), browser or "Edge/Chrome not found"),
        ("Desktop Layer", bool(parent_hwnd), hex(parent_hwnd) if parent_hwnd else "Progman/WorkerW not found"),
    ]
    print("+--------------------+--------+----------------------------------------------+")
    print("| Component          | Status | Details                                      |")
    print("+--------------------+--------+----------------------------------------------+")
    for name, ok, detail in checks:
        st = "OK" if ok else "FAIL"
        print(f"| {name:<18} | {st:<6} | {str(detail)[:44]:<44} |")
    print("+--------------------+--------+----------------------------------------------+")


def _cli_arg_value(flag: str) -> str | None:
    if flag in sys.argv:
        idx = sys.argv.index(flag)
        if idx + 1 < len(sys.argv):
            return sys.argv[idx + 1]
    return None


if __name__ == "__main__":
    _attach_parent_console()
    if "--help" in sys.argv or "-h" in sys.argv:
        print("Spotify Wallpaper Sync CLI")
        print("  --wallpaper        Launch live wallpaper behind desktop icons")
        print("  --no-window        Start background server + tray without opening a window")
        print("  --theme <name>     monochrome | album_full | album_lyrics | album_cover")
        print("  --effect <name>    shooting_star | constellation | beat_pulse | minimal_drift | ascii_matrix")
        print("  --doctor           Print ASCII subsystem health table")
        print("  --status           Print live /api/state JSON")
        print("  --detach           Detach wallpaper and restore desktop")
        print("  --quit             Stop running instance cleanly")
        sys.exit(0)
    if "--doctor" in sys.argv:
        _run_doctor()
        sys.exit(0)
    if "--status" in sys.argv:
        try:
            raw = urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/state", timeout=2.0).read().decode("utf-8")
            print(json.dumps(json.loads(raw), indent=2))
        except Exception as e:
            print(json.dumps({"running": False, "error": str(e)}))
        sys.exit(0)
    if "--detach" in sys.argv:
        try:
            req = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/wallpaper/detach", data=b"{}", method="POST")
            print(urllib.request.urlopen(req, timeout=3.0).read().decode("utf-8"))
        except Exception as e:
            print(json.dumps({"ok": False, "error": str(e)}))
        sys.exit(0)
    if "--quit" in sys.argv:
        try:
            req = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/shutdown", data=b"{}", method="POST")
            print(urllib.request.urlopen(req, timeout=3.0).read().decode("utf-8"))
        except Exception as e:
            print(json.dumps({"ok": False, "error": str(e)}))
        sys.exit(0)

    # Single-instance OS mutex + stop prior server cleanly before instantiating WallpaperSyncServer
    _mutex_handle = None
    if sys.platform == "win32":
        import ctypes
        _mutex_handle = ctypes.windll.kernel32.CreateMutexW(None, False, "Local\\SpotifyWallpaperSync_ServerMutex")

    _stop_existing_instance()
    st = get_app_state()

    theme_arg = _cli_arg_value("--theme")
    if theme_arg in VALID_THEMES:
        st.theme = theme_arg
        st._save_settings()
    effect_arg = _cli_arg_value("--effect")
    if effect_arg in VALID_EFFECTS:
        st.effect_style = effect_arg
        st._save_settings()

    wallpaper_arg = "--wallpaper" in sys.argv
    no_window = "--no-window" in sys.argv
    url = f"http://127.0.0.1:{PORT}" + ("?wallpaper=1" if wallpaper_arg else "")

    print(f"Spotify Wallpaper Sync running at {url}")
    try:
        asyncio.run(_serve(url, wallpaper_arg, no_window))
    except KeyboardInterrupt:
        pass
