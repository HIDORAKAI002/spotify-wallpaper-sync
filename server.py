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

from spotify_media import SpotifyMediaTracker, _exe_for_app_id
from lyrics_engine import LyricsEngine, build_demo_lyrics
from audio_analyzer import AudioToneAnalyzer
from media_fallback import is_spotify_audio_active
from wallpaper_host import (
    WindowsWallpaperHost,
    get_monitor_layout,
    DesktopMouseBridge,
    is_fullscreen_app_active,
    set_run_on_startup,
    is_run_on_startup_enabled,
    kill_competing_wallpapers,
)
from tray_icon import WallpaperTray
from updater import APP_VERSION, check_latest_release, default_update_state, launch_self_update
try:
    from plugins import install_rgb_strip_plugin, load_strip_sync_class
except Exception:
    install_rgb_strip_plugin = None
    load_strip_sync_class = None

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
VISUAL_DEFAULTS = {"edge": "off", "art": "off", "text_animation": "fade", "visualizer": False, "camera": False, "gta_transition": False, "emoji": "off", "screen_layout": "span"}
VISUAL_CHOICES = {
    "edge": {"off", "album", "rgb"},
    "art": {"off", "cover", "zoom"},
    "text_animation": {
        "fade",
        "pop",
        "slide",
        "curtain",
        "cylinder",
        "scramble",
        "skew_bounce",
        "blur_reveal",
        "converge",
    },
    "emoji": {"off", "color", "mono"},
    "screen_layout": {"span", "split", "lyrics_all", "art_all"},
}

def valid_visual_options(options):
    if not isinstance(options, dict):
        return {}
    result = {}
    for key, value in options.items():
        if key in VISUAL_CHOICES and isinstance(value, str) and value in VISUAL_CHOICES[key]:
            result[key] = value
        elif key in {"visualizer", "camera", "gta_transition"} and isinstance(value, bool):
            result[key] = value
    return result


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
        self.monitor_layout = get_monitor_layout()
        self.ws_clients: set[web.WebSocketResponse] = set()

        self.current_track_id: str = ""
        self.current_lyrics: dict = {"status": "idle", "lines": [], "words": []}
        self.demo_mode: bool = False
        self.demo_start_ts: float = time.monotonic()
        self.demo_lyrics: dict = build_demo_lyrics()
        self.sync_offset_ms: int = 0
        self.track_offsets: dict[str, int] = {}
        self.visual_options = VISUAL_DEFAULTS.copy()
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
        self.update_info: dict = default_update_state()
        self._tray_ref = None
        self._update_task: asyncio.Task | None = None
        self._lyrics_task: asyncio.Task | None = None
        self._launch_timer: threading.Timer | None = None
        self._stop_event: asyncio.Event | None = None
        self._loop: asyncio.AbstractEventLoop | None = None
        self._last_near_arrow: bool = False
        self._last_near_island: bool = False
        self._settings_lock = threading.Lock()
        self._shutdown_started: bool = False
        self.strip_light = None
        if load_strip_sync_class is not None:
            plugin_cls, src_label, ext_installed = load_strip_sync_class(DATA_DIR, BUNDLE_DIR)
            if plugin_cls is not None:
                self.strip_light = plugin_cls(
                    state_provider=self._strip_state_snapshot,
                    on_change=self._on_strip_status_change,
                )
                self.strip_light.plugin_source = src_label
                self.strip_light.plugin_installed = ext_installed
        self._load_settings()

    def _load_settings(self):
        if SETTINGS_PATH.exists():
            try:
                data = json.loads(SETTINGS_PATH.read_text(encoding="utf-8-sig"))
                self.visual_options.update(valid_visual_options(data.get("visual_options")))
                if data.get("theme") in VALID_THEMES:
                    self.theme = data["theme"]
                if data.get("font_family") in VALID_FONTS:
                    self.font_family = data["font_family"]
                if data.get("effect_style") in VALID_EFFECTS:
                    self.effect_style = data["effect_style"]
                if data.get("display_mode") in {"word", "line", "chat"}:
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
                if self.strip_light is not None and isinstance(data.get("strip_light"), dict):
                    self.strip_light.load_config(data["strip_light"])
            except Exception:
                pass

    def _save_settings(self):
        with self._settings_lock:
            try:
                tmp = SETTINGS_PATH.with_name(f"{SETTINGS_PATH.name}.{threading.get_ident()}.tmp")
                tmp.write_text(
                    json.dumps({
                        "visual_options": self.visual_options,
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
                        "strip_light": self.strip_light.export_config() if self.strip_light else {},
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

        async def _send_one(ws):
            await asyncio.wait_for(ws.send_str(raw), timeout=0.5)

        results = await asyncio.gather(*(_send_one(ws) for ws in clients), return_exceptions=True)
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
            "monitor_layout": self.monitor_layout,
            "visual_options": self.visual_options,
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
            "update": self.update_info,
            "audio": self.audio.snapshot(),
            "strip_light": self.strip_light.status_dict() if self.strip_light else {"available": False},
        }

    def _strip_state_snapshot(self) -> dict:
        audio = self.audio.snapshot()
        if self.demo_mode:
            pos = (time.monotonic() - self.demo_start_ts) % 32.0
            pal_rgb = DEMO_PALETTE["rgb"]
            is_playing = True
        else:
            snap = self.media.snapshot()
            pos = snap.get("position_sec") or 0.0
            is_playing = bool(snap.get("is_playing"))
            pal_rgb = (snap.get("palette") or {}).get("rgb") or [255, 255, 255]
        theme_rgb = [255, 255, 255] if self.theme == "monochrome" else pal_rgb
        return {
            "edge": self.visual_options.get("edge", "off"),
            "song_time": pos,
            "palette_rgb": theme_rgb,
            "energy": audio.get("energy", 0.0),
            "beat_strength": audio.get("beat_strength", 0.0),
            "is_playing": is_playing,
            "paused_for_fullscreen": self.paused_for_fullscreen,
        }

    def _on_strip_status_change(self):
        st_dict = self.strip_light.status_dict() if self.strip_light else {}
        if self._tray_ref is not None:
            self._tray_ref.set_strip_status(
                bool(st_dict.get("enabled")),
                bool(st_dict.get("connected")),
                str(st_dict.get("name") or ""),
            )
        loop = self._loop
        if loop and not loop.is_closed() and self.ws_clients:
            try:
                loop.call_soon_threadsafe(
                    lambda: asyncio.create_task(self.broadcast({"type": "tick", "data": self._active_payload()}))
                )
            except RuntimeError:
                pass

    async def media_and_telemetry_loop(self):
        last_media_poll = 0.0
        last_audio_gate_check = 0.0
        last_exclusive_check = 0.0
        last_fs_check = 0.0
        last_monitor_check = 0.0
        last_heal_check = 0.0
        last_update_check = time.monotonic() - 297.0  # first check ~3s after startup, then every 5 min
        last_reattach_attempt = 0.0
        last_mouse_down = False
        media_task = None
        loop = asyncio.get_running_loop()
        while True:
            try:
                now = time.monotonic()
                if now - last_monitor_check >= 5.0:
                    last_monitor_check = now
                    new_layout = await loop.run_in_executor(None, get_monitor_layout)
                    if new_layout != self.monitor_layout:
                        self.monitor_layout = new_layout
                        if self.host.is_attached:
                            await loop.run_in_executor(None, self.host.sync_monitor_layout)
                if self.host.is_attached:
                    alive = self.host.verify_attached_alive()
                    if not alive and (now - last_reattach_attempt >= 4.0):
                        last_reattach_attempt = now
                        url = f"http://127.0.0.1:{PORT}?wallpaper=1"
                        await loop.run_in_executor(None, self.host.launch_window, url, True)
                if self.exclusive_wallpaper_mode and (now - last_exclusive_check >= 30.0):
                    last_exclusive_check = now
                    await loop.run_in_executor(None, kill_competing_wallpapers)
                if self.auto_pause_fullscreen and (now - last_fs_check >= 1.0):
                    last_fs_check = now
                    self.paused_for_fullscreen = await loop.run_in_executor(
                        None, is_fullscreen_app_active, self.host.attached_hwnd, self.host.snapshot_own_pids()
                    )
                elif not self.auto_pause_fullscreen:
                    self.paused_for_fullscreen = False

                if now - last_media_poll >= 0.12 and (media_task is None or media_task.done()):
                    last_media_poll = now
                    media_task = asyncio.create_task(self._poll_media())

                if now - last_audio_gate_check >= 0.25:
                    last_audio_gate_check = now
                    if self.demo_mode:
                        self.audio.set_audio_gate(True)
                    else:
                        snap = self.media.snapshot()
                        if snap.get("is_playing") and snap.get("track_id"):
                            expected_exe = getattr(self.media, "source_exe", "") or _exe_for_app_id(snap.get("source_app", ""))
                            allowed_audio = await loop.run_in_executor(None, is_spotify_audio_active, expected_exe)
                            self.audio.set_audio_gate(allowed_audio)
                        else:
                            self.audio.set_audio_gate(False)

                # Auto-heal transient failed/missing lyric fetches while track is playing
                if now - last_heal_check >= 6.0:
                    last_heal_check = now
                    if (
                        self.current_track_id
                        and not self.demo_mode
                        and self.current_lyrics.get("status") in ("error", "idle")
                        and (self._lyrics_task is None or self._lyrics_task.done())
                    ):
                        snap = self.media.snapshot()
                        if snap.get("track_id") == self.current_track_id and snap.get("title"):
                            self._lyrics_task = asyncio.create_task(
                                self._fetch_and_broadcast_lyrics(self.current_track_id, snap)
                            )

                if now - last_update_check >= 300.0 and (self._update_task is None or self._update_task.done()):
                    last_update_check = now
                    self._update_task = asyncio.create_task(self.refresh_update_status())

                if self.ws_clients:
                    if self.host.is_attached and not self.paused_for_fullscreen:
                        mouse = await loop.run_in_executor(None, self.mouse_bridge.poll, self.host.attached_hwnd)
                        near = bool(mouse["on_desktop"] and mouse["near_arrow"])
                        near_island = bool(mouse["on_desktop"] and mouse.get("near_island"))
                        mouse_down = bool(mouse["on_desktop"] and mouse.get("down"))
                        if (
                            (mouse["on_desktop"] and mouse["clicked"])
                            or mouse_down
                            or last_mouse_down
                            or near
                            or self._last_near_arrow
                            or near_island
                            or self._last_near_island
                        ):
                            await self.broadcast({"type": "desktop_mouse", "data": mouse})
                        self._last_near_arrow = near
                        self._last_near_island = near_island
                        last_mouse_down = mouse_down
                    elif self._last_near_arrow or self._last_near_island or last_mouse_down:
                        self._last_near_arrow = False
                        self._last_near_island = False
                        last_mouse_down = False
                        await self.broadcast({"type": "desktop_mouse", "data": {"on_desktop": False, "clicked": False, "down": False, "x": 0, "y": 0, "near_arrow": False, "near_island": False}})
                    await self.broadcast({"type": "tick", "data": self._active_payload()})
                await asyncio.sleep(0.45 if self.paused_for_fullscreen else 0.033)  # ~30 FPS (throttled when paused)
            except asyncio.CancelledError:
                if media_task and not media_task.done():
                    media_task.cancel()
                    await asyncio.gather(media_task, return_exceptions=True)
                break
            except Exception:
                await asyncio.sleep(0.2)

    async def _poll_media(self):
        try:
            snap = await asyncio.wait_for(self.media.poll(), timeout=3.5)
        except asyncio.TimeoutError:
            snap = self.media.snapshot()
        except Exception:
            return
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

    async def _fetch_and_broadcast_lyrics(self, tid: str, snap: dict, bypass_cache: bool = False):
        try:
            fetched = await self.lyrics.fetch_lyrics(
                snap["title"], snap["artist"], snap["album"], snap["duration_sec"], bypass_cache=bypass_cache
            )
            if tid == self.current_track_id:
                self.current_lyrics = fetched
                if self.media.duration_sec <= 0 and fetched.get("lines"):
                    last_end = max((float(ln.get("end") or 0) for ln in fetched["lines"]), default=0.0)
                    if last_end > 5.0:
                        self.media.duration_sec = round(last_end + 3.0, 2)
                        self.media._duration_estimated = True
                if not self.demo_mode:
                    await self.broadcast({"type": "lyrics", "track_id": tid, "data": fetched})
        except asyncio.CancelledError:
            pass

    async def refresh_update_status(self) -> dict:
        info = await check_latest_release(APP_VERSION)
        changed = info != self.update_info
        self.update_info = info
        if self._tray_ref is not None:
            self._tray_ref.set_update_info(info.get("latest_version", ""), bool(info.get("update_available")))
        if changed and self.ws_clients:
            await self.broadcast({"type": "tick", "data": self._active_payload()})
        return info


app_state: WallpaperSyncServer | None = None


def get_app_state() -> WallpaperSyncServer:
    global app_state
    if app_state is None:
        app_state = WallpaperSyncServer()
    return app_state


async def index_handler(_req):
    return web.FileResponse(STATIC_DIR / "index.html")


async def ws_handler(req):
    ws = web.WebSocketResponse(heartbeat=20.0)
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
            elif act == "set_visual_options":
                options = valid_visual_options(data.get("options"))
                if options:
                    app_state.visual_options.update(options)
                    app_state._save_settings()
                    await app_state.broadcast({"type": "tick", "data": app_state._active_payload()})
            elif act == "media_control":
                command = data.get("command")
                if command in {"play", "pause", "toggle", "next", "previous"}:
                    result = await app_state.media.control(command)
                    await ws.send_str(json.dumps({"type": "media_control_result", "command": command, "result": result}))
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
                    app_state.current_track_id = tid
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
                if m in {"word", "line", "chat"}:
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
            elif act == "check_updates":
                info = await app_state.refresh_update_status()
                await ws.send_str(json.dumps({"type": "update_status", "data": info}))
            elif act == "apply_update":
                res = await asyncio.get_running_loop().run_in_executor(
                    None, launch_self_update, app_state.update_info
                )
                await ws.send_str(json.dumps({"type": "update_started", "data": res}))
            elif act == "strip_scan" and app_state.strip_light is not None:
                app_state.strip_light.trigger_scan()
            elif act == "strip_connect" and app_state.strip_light is not None:
                app_state.strip_light.trigger_connect(
                    address=str(data.get("address") or ""),
                    name=str(data.get("name") or ""),
                    protocol=str(data.get("protocol") or ""),
                )
                app_state._save_settings()
            elif act == "strip_disconnect" and app_state.strip_light is not None:
                await app_state.strip_light.disconnect_strip()
                app_state._save_settings()
            elif act == "strip_set_enabled" and app_state.strip_light is not None:
                await app_state.strip_light.set_enabled(bool(data.get("enabled", False)))
                app_state._save_settings()
            elif act == "strip_set_color_order" and app_state.strip_light is not None:
                app_state.strip_light.set_color_order(str(data.get("color_order") or "RGB"))
                app_state._save_settings()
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


async def api_strip_status(_req):
    return web.json_response(app_state.strip_light.status_dict() if app_state.strip_light else {"available": False})


async def api_strip_scan(_req):
    if app_state.strip_light is None:
        return web.json_response({"ok": False, "error": "Strip plugin unavailable"}, status=501)
    app_state.strip_light.trigger_scan()
    return web.json_response({"ok": True, "strip_light": app_state.strip_light.status_dict()})


async def api_strip_connect(req):
    if app_state.strip_light is None:
        return web.json_response({"ok": False, "error": "Strip plugin unavailable"}, status=501)
    try:
        body = await req.json()
    except Exception:
        body = {}
    app_state.strip_light.trigger_connect(
        address=str(body.get("address") or ""),
        name=str(body.get("name") or ""),
        protocol=str(body.get("protocol") or ""),
    )
    app_state._save_settings()
    return web.json_response({"ok": True, "strip_light": app_state.strip_light.status_dict()})


async def api_strip_disconnect(_req):
    if app_state.strip_light is None:
        return web.json_response({"ok": False, "error": "Strip plugin unavailable"}, status=501)
    await app_state.strip_light.disconnect_strip()
    app_state._save_settings()
    return web.json_response({"ok": True, "strip_light": app_state.strip_light.status_dict()})


async def api_thumbnail(_req):
    raw = app_state.media.thumbnail_bytes
    if not raw or app_state.media.thumbnail_track_id != app_state.media.track_id:
        return web.Response(status=404, text="No thumbnail")
    ctype = "image/png" if raw[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
    return web.Response(body=raw, content_type=ctype, headers={"Cache-Control": "no-store"})


async def api_media_bridge(req):
    cors = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
    }
    if req.method == "OPTIONS":
        return web.Response(status=204, headers=cors)
    try:
        body = await req.json()
    except Exception:
        return web.json_response({"ok": False, "error": "Invalid JSON"}, status=400, headers=cors)
    app_state.media.update_bridge_state(body)
    return web.json_response({"ok": True}, headers=cors)


def _request_shutdown(st):
    """Stop the app when its preview, tray or local API requests shutdown."""
    if not st or st._stop_event is None or st._loop is None:
        return
    if getattr(st, "_shutdown_started", False) is not True:
        st._shutdown_started = True
        # Some native APIs can ignore cancellation during asyncio shutdown.
        watchdog = threading.Timer(8.0, lambda: os._exit(0))
        watchdog.daemon = True
        watchdog.start()
    try:
        if not st._loop.is_closed():
            st._loop.call_soon_threadsafe(st._stop_event.set)
    except RuntimeError:
        pass


async def api_shutdown(_req):
    _request_shutdown(app_state)
    return web.json_response({"ok": True})


async def api_update_check(_req):
    info = await app_state.refresh_update_status()
    return web.json_response(info)


async def api_update_apply(_req):
    res = await asyncio.get_running_loop().run_in_executor(
        None, launch_self_update, app_state.update_info
    )
    return web.json_response(res)


async def on_startup(app):
    st = get_app_state()
    st._loop = asyncio.get_running_loop()
    if st.run_on_startup:
        await st._loop.run_in_executor(None, set_run_on_startup, True)
    st.audio.start()
    if st.strip_light is not None:
        st.strip_light.start()
    app["loop_task"] = asyncio.create_task(st.media_and_telemetry_loop())

    def _quit_all():
        _request_shutdown(st)

    # The host only invokes this for an actual user-initiated preview close.
    st.host.on_preview_closed = _quit_all

    def _schedule_loop(coro_fn):
        loop = st._loop
        if loop and not loop.is_closed():
            try:
                loop.call_soon_threadsafe(lambda: asyncio.create_task(coro_fn()))
            except RuntimeError:
                pass

    def _open_live_settings():
        _schedule_loop(lambda: st.broadcast({"type": "open_settings"}))

    def _tray_set_theme(t: str):
        if t in VALID_THEMES:
            async def _apply():
                st.theme = t
                st._save_settings()
                await st.broadcast({"type": "tick", "data": st._active_payload()})
            _schedule_loop(_apply)

    def _tray_set_effect(ef: str):
        if ef in VALID_EFFECTS:
            async def _apply():
                st.effect_style = ef
                st._save_settings()
                await st.broadcast({"type": "tick", "data": st._active_payload()})
            _schedule_loop(_apply)

    tray = WallpaperTray(
        on_preview=lambda: st.host.launch_window(f"http://127.0.0.1:{PORT}", wallpaper_mode=False),
        on_wallpaper=lambda: st.host.launch_window(f"http://127.0.0.1:{PORT}?wallpaper=1", wallpaper_mode=True),
        on_settings=_open_live_settings,
        on_detach=st.host.detach,
        on_quit=_quit_all,
        on_set_theme=_tray_set_theme,
        on_set_effect=_tray_set_effect,
        on_update=lambda: launch_self_update(st.update_info),
        on_strip_toggle=lambda: _schedule_loop(
            lambda: (
                st.strip_light.set_enabled(not st.strip_light.enabled)
                if st.strip_light is not None
                else asyncio.sleep(0)
            )
        ),
    )
    st._tray_ref = tray
    if st.strip_light is not None:
        sdict = st.strip_light.status_dict()
        tray.set_strip_status(bool(sdict.get("enabled")), bool(sdict.get("connected")), str(sdict.get("name") or ""))
    tray.start()
    app["tray"] = tray


async def on_shutdown(app):
    """Close open WebSockets first so aiohttp doesn't stall 60s waiting in cleanup."""
    st = get_app_state()
    if st._launch_timer is not None:
        st._launch_timer.cancel()
        st._launch_timer = None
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
        try:
            await st._lyrics_task
        except asyncio.CancelledError:
            pass
    if st._update_task and not st._update_task.done():
        st._update_task.cancel()
        try:
            await st._update_task
        except asyncio.CancelledError:
            pass
    st.audio.stop()
    if st.strip_light is not None:
        await st.strip_light.shutdown()
    await st.media.shutdown()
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
    app.router.add_route("*", "/api/media_bridge", api_media_bridge)
    app.router.add_post("/api/wallpaper/attach", api_attach)
    app.router.add_post("/api/wallpaper/detach", api_detach)
    app.router.add_post("/api/wallpaper/launch", api_launch)
    app.router.add_post("/api/update/check", api_update_check)
    app.router.add_post("/api/update/apply", api_update_apply)
    app.router.add_post("/api/shutdown", api_shutdown)
    app.router.add_get("/api/strip/status", api_strip_status)
    app.router.add_post("/api/strip/scan", api_strip_scan)
    app.router.add_post("/api/strip/connect", api_strip_connect)
    app.router.add_post("/api/strip/disconnect", api_strip_disconnect)
    app.router.add_static("/static", STATIC_DIR)
    return app


_ORIG_URLOPEN = urllib.request.urlopen
_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _local_urlopen(target, timeout: float = 2.0):
    """Open localhost URLs without routing through HTTP_PROXY/HTTPS_PROXY."""
    if urllib.request.urlopen is _ORIG_URLOPEN:
        return _NO_PROXY_OPENER.open(target, timeout=timeout)
    return urllib.request.urlopen(target, timeout=timeout)


def _stop_existing_instance():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.4)
        if s.connect_ex(("127.0.0.1", PORT)) != 0:
            return True
    try:
        with _local_urlopen(f"http://127.0.0.1:{PORT}/api/state", timeout=2.0) as response:
            state = json.load(response)
        if not isinstance(state, dict) or "track" not in state or "wallpaper_attached" not in state:
            return False
        req = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/shutdown", data=b"{}", method="POST")
        _local_urlopen(req, timeout=2.0).read()
    except Exception:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.15)
            return s.connect_ex(("127.0.0.1", PORT)) != 0
    # Allow the old instance time to clean up or reach its shutdown watchdog.
    for _ in range(100):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.15)
            if s.connect_ex(("127.0.0.1", PORT)) != 0:
                return True
        time.sleep(0.1)
    # Never kill an unrelated process merely because it owns the port.
    return False


async def _serve(url: str, wallpaper_arg: bool, no_window: bool, startup_lock=None):
    st = get_app_state()
    st._stop_event = asyncio.Event()
    runner = web.AppRunner(create_app())
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", PORT)
    lock_released = False
    try:
        await site.start()
        if startup_lock is not None:
            _release_startup_lock(startup_lock)
            lock_released = True

        if not no_window:
            t = threading.Timer(0.9, st.host.launch_window, args=(url, wallpaper_arg))
            t.daemon = True
            st._launch_timer = t
            t.start()

        await st._stop_event.wait()
    finally:
        if startup_lock is not None and not lock_released:
            _release_startup_lock(startup_lock)
        await runner.cleanup()


def _acquire_startup_lock():
    """Serialize replacements across installed and source copies in this session."""
    if sys.platform != "win32":
        return None
    import ctypes
    from ctypes import wintypes
    kernel = ctypes.windll.kernel32
    kernel.CreateMutexW.argtypes = [wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.CreateMutexW.restype = wintypes.HANDLE
    kernel.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    kernel.WaitForSingleObject.restype = wintypes.DWORD
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    handle = kernel.CreateMutexW(None, False, "Local\\SpotifyWallpaperSync_ServerMutex")
    if not handle:
        raise OSError("Unable to create application startup lock")
    result = kernel.WaitForSingleObject(handle, 15000)
    if result not in (0, 0x80):  # WAIT_OBJECT_0 / WAIT_ABANDONED
        kernel.CloseHandle(handle)
        raise RuntimeError("Another application instance is still starting")
    return handle


def _release_startup_lock(handle):
    if handle is not None:
        import ctypes
        from ctypes import wintypes
        kernel = ctypes.windll.kernel32
        kernel.ReleaseMutex.argtypes = [wintypes.HANDLE]
        kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        kernel.ReleaseMutex(handle)
        kernel.CloseHandle(handle)


def _run_doctor():
    from spotify_media import HAS_GSMTC, HAS_PIL
    from audio_analyzer import HAS_AUDIO
    from tray_icon import HAS_TRAY
    from wallpaper_host import _find_browser_exe, _find_desktop_layer
    from media_fallback import check_npsmsvc_health, probe_fallback_media

    browser = _find_browser_exe()
    parent_hwnd, _ = _find_desktop_layer()
    npsm_ok, npsm_info = check_npsmsvc_health()
    fb = probe_fallback_media()
    checks = [
        ("WinRT GSMTC", HAS_GSMTC and npsm_ok, npsm_info if HAS_GSMTC else "winrt package missing"),
        ("Fallback Sync", True, f"{fb['title']} ({fb['source_app']})" if fb else "Title+CoreAudio ready"),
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
        print(f"Spotify Wallpaper Sync v{APP_VERSION} CLI")
        print("  --wallpaper                  Launch live wallpaper behind desktop icons")
        print("  --no-window                  Start background server + tray without opening a window")
        print("  --theme <name>               monochrome | album_full | album_lyrics | album_cover")
        print("  --effect <name>              shooting_star | constellation | beat_pulse | minimal_drift | ascii_matrix")
        print("  --install-plugin rgb-strip   Install & enable external RGB Strip Light Sync plugin")
        print("  --doctor                     Print ASCII subsystem health table")
        print("  --status                     Print live /api/state JSON")
        print("  --detach                     Detach wallpaper and restore desktop")
        print("  --quit                       Stop running instance cleanly")
        print("  --version                    Print current app version")
        sys.exit(0)
    if "--version" in sys.argv or "-v" in sys.argv:
        print(APP_VERSION)
        sys.exit(0)
    if "--install-plugin" in sys.argv:
        slug = (_cli_arg_value("--install-plugin") or "rgb-strip").strip().lower()
        if slug not in {"rgb-strip", "rgb-strip-sync", "strip", "rgb"}:
            print(f"Unknown plugin: {slug}")
            sys.exit(1)
        if install_rgb_strip_plugin is None:
            print("Plugin installer module unavailable.")
            sys.exit(1)
        res = install_rgb_strip_plugin(DATA_DIR, BUNDLE_DIR)
        st = get_app_state()
        if st.strip_light is not None:
            st.strip_light.enabled = True
            st.strip_light.auto_connect = True
            st.strip_light.plugin_installed = True
            st._save_settings()
        print(json.dumps({"ok": res["ok"], "plugin": "rgb-strip-sync", **res}, indent=2))
        sys.exit(0 if res["ok"] else 1)
    if "--doctor" in sys.argv:
        _run_doctor()
        sys.exit(0)
    if "--status" in sys.argv:
        try:
            raw = _local_urlopen(f"http://127.0.0.1:{PORT}/api/state", timeout=2.0).read().decode("utf-8")
            print(json.dumps(json.loads(raw), indent=2))
        except Exception as e:
            print(json.dumps({"running": False, "error": str(e)}))
        sys.exit(0)
    if "--detach" in sys.argv:
        try:
            req = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/wallpaper/detach", data=b"{}", method="POST")
            print(_local_urlopen(req, timeout=3.0).read().decode("utf-8"))
        except Exception as e:
            print(json.dumps({"ok": False, "error": str(e)}))
        sys.exit(0)
    if "--quit" in sys.argv:
        try:
            req = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/shutdown", data=b"{}", method="POST")
            print(_local_urlopen(req, timeout=3.0).read().decode("utf-8"))
        except Exception as e:
            print(json.dumps({"ok": False, "error": str(e)}))
        sys.exit(0)

    try:
        _mutex_handle = _acquire_startup_lock()
    except (OSError, RuntimeError) as exc:
        print(f"Unable to start: {exc}")
        sys.exit(1)
    lock_released_early = False
    try:
        if not _stop_existing_instance():
            _release_startup_lock(_mutex_handle)
            lock_released_early = True
            print(f"Unable to start: port {PORT} is still in use. Close the other instance and retry.")
            sys.exit(1)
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
        lock_released_early = True
        asyncio.run(_serve(url, wallpaper_arg, no_window, _mutex_handle))
    except KeyboardInterrupt:
        pass
    finally:
        if not lock_released_early:
            _release_startup_lock(_mutex_handle)
