import asyncio
import base64
from collections import OrderedDict
import colorsys
import datetime
import inspect
import io
import math
import re
import threading
import time
from typing import Optional
import aiohttp

from media_fallback import (
    fetch_itunes_track_metadata,
    list_browser_window_titles,
    probe_fallback_media,
    send_media_key_fallback,
)

_BROWSER_APP_HINTS = (
    ("chrome", "chrome.exe"),
    ("msedge", "msedge.exe"),
    ("edge", "msedge.exe"),
    ("brave", "brave.exe"),
    ("opera", "opera.exe"),
    ("vivaldi", "vivaldi.exe"),
    ("firefox", "firefox.exe"),
)

_NON_SPOTIFY_SOURCE_RE = re.compile(
    r"\b(aniwave|hianime|9anime|gogoanime|zoro\.to|aniwatch|crunchyroll|funimation|hidive|bilibili|netflix|disney\+|prime\s*video|twitch|youtube(?:\s+music)?|apple\s*music|tidal|soundcloud|dailymotion|vimeo)\b"
    r"|\b(?:episode|ep)\s*\d+\b|\bs\d{1,2}\s*e\d{1,2}\b|\.(?:mp4|mkv|webm|avi|mov)\b",
    re.I,
)


def _is_browser_app_id(app_id: str) -> bool:
    app_l = (app_id or "").strip().lower()
    if app_l == "browser":
        return True
    return any(tok in app_l for tok, _ in _BROWSER_APP_HINTS)


def _exe_for_app_id(app_id: str) -> str:
    app_l = (app_id or "").strip().lower()
    if "spotify" in app_l:
        return "spotify.exe"
    for tok, exe in _BROWSER_APP_HINTS:
        if tok in app_l:
            return exe
    return ""


def _is_spotify_bridge_payload(data: dict) -> bool:
    if not isinstance(data, dict):
        return False
    origin = str(data.get("origin") or "").strip().lower()
    if origin and not origin.startswith("https://open.spotify.com"):
        return False
    src = str(data.get("source_app") or "").strip().lower()
    if src and _NON_SPOTIFY_SOURCE_RE.search(src):
        return False
    title = str(data.get("title") or "").strip()
    artist = str(data.get("artist") or "").strip()
    if _NON_SPOTIFY_SOURCE_RE.search(f"{title} {artist}"):
        return False
    return bool(title and artist)


def is_allowed_spotify_gsmtc_session(
    app_id: str,
    title: str,
    artist: str,
    album: str,
    browser_titles: Optional[list[tuple[str, str]]] = None,
    bridge_match: bool = False,
) -> bool:
    """
    Allows ONLY Spotify Desktop sessions and verified Spotify Web Player (open.spotify.com)
    browser sessions. Strictly blocks anime/video sites, YouTube, IDE videos, and non-Spotify players.
    """
    app_l = (app_id or "").strip().lower()
    if "spotify" in app_l:
        return True
    if not _is_browser_app_id(app_id):
        return False

    t = (title or "").strip()
    a = (artist or "").strip()
    al = (album or "").strip()
    if not t or not a:
        return False
    if _NON_SPOTIFY_SOURCE_RE.search(f"{t} {a}"):
        return False
    if bridge_match:
        return True

    t_low = t.lower()
    a_low = a.lower()
    if browser_titles is not None:
        has_spotify_bullet = False
        for _, raw_win in browser_titles:
            w_low = raw_win.lower()
            if t_low in w_low and (
                "youtube" in w_low or "aniwave" in w_low or "hianime" in w_low
                or "crunchyroll" in w_low or "apple music" in w_low or " - tidal" in w_low
            ) and "\u2022" not in raw_win and "\u00b7" not in raw_win:
                return False
            if (f"{t_low} \u2022 {a_low}" in w_low or f"{t_low} \u00b7 {a_low}" in w_low) and not _NON_SPOTIFY_SOURCE_RE.search(w_low):
                has_spotify_bullet = True
        if has_spotify_bullet:
            return True

    # Spotify Web Player (open.spotify.com) consistently populates both artist and album metadata
    return bool(a and al)

try:
    from PIL import Image, ImageFile
    ImageFile.LOAD_TRUNCATED_IMAGES = True
    HAS_PIL = True
except Exception:
    Image = None
    ImageFile = None
    HAS_PIL = False

try:
    from winrt.windows.media.control import (
        GlobalSystemMediaTransportControlsSessionManager as MediaManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
    )
    from winrt.windows.storage.streams import DataReader
    HAS_GSMTC = True
except Exception:
    MediaManager = None
    PlaybackStatus = None
    DataReader = None
    HAS_GSMTC = False


MANAGER_TIMEOUT_SEC = 1.2
MANAGER_BACKOFF_MAX = 12.0


def _safe_float(val, default: float = 0.0) -> float:
    try:
        f = float(val)
        return f if math.isfinite(f) else default
    except (TypeError, ValueError):
        return default


async def _await_winrt_op(op, timeout_sec: float):
    """
    Poll an IAsyncOperation/IAsyncAction instead of awaiting wrap_async().
    WinRT's wrap_async retries awaiting op.completed on cancellation, which can
    hang forever if an underlying COM/RPC service (e.g. NPSMSvc) is stalled.
    Supports Python awaitables directly for unit test mocks.
    """
    if op is None:
        return None
    if inspect.isawaitable(op) and not hasattr(op, "status"):
        return await asyncio.wait_for(op, timeout=timeout_sec)
    deadline = time.monotonic() + max(0.05, timeout_sec)
    while True:
        status = int(op.status)
        if status == 1:
            return op.get_results()
        if status != 0:
            raise RuntimeError(f"WinRT async operation ended with status={status}")
        if time.monotonic() >= deadline:
            try:
                op.cancel()
            except Exception:
                pass
            raise asyncio.TimeoutError()
        await asyncio.sleep(0.02)

DEFAULT_PALETTE = {
    "bg": "#06060a",
    "fg": "#f0f0f5",
    "lyrics": "#ffffff",
    "accent": "#ffffff",
    "rgb": [255, 255, 255],
}


def _hsl_to_hex(h: float, s: float, l: float) -> str:
    r, g, b = colorsys.hls_to_rgb(h % 1.0, max(0.0, min(1.0, l)), max(0.0, min(1.0, s)))
    return f"#{int(r * 255):02x}{int(g * 255):02x}{int(b * 255):02x}"


_IMG_VERIFY_LOCK = threading.Lock()


def _inspect_thumbnail_bytes(raw_bytes: bytes) -> tuple[bool, int, int]:
    """Returns (is_complete, width, height) strictly rejecting truncated WinRT streams."""
    if not HAS_PIL or not raw_bytes:
        return (bool(raw_bytes), 0, 0)
    with _IMG_VERIFY_LOCK:
        prev_trunc = bool(getattr(ImageFile, "LOAD_TRUNCATED_IMAGES", True))
        try:
            ImageFile.LOAD_TRUNCATED_IMAGES = False
            with Image.open(io.BytesIO(raw_bytes)) as img:
                img.load()
                w, h = img.size
            return (True, int(w), int(h))
        except Exception:
            return (False, 0, 0)
        finally:
            ImageFile.LOAD_TRUNCATED_IMAGES = prev_trunc


def _extract_palette_from_bytes(raw_bytes: bytes) -> dict:
    if not HAS_PIL or not raw_bytes:
        return dict(DEFAULT_PALETTE)
    try:
        img = Image.open(io.BytesIO(raw_bytes)).convert("RGB").resize((48, 48))
        quant = img.quantize(colors=8, method=Image.Quantize.MEDIANCUT)
        pal = quant.getpalette() or []
        counts = quant.getcolors() or []
        if not counts or not pal:
            return dict(DEFAULT_PALETTE)

        candidates = []
        for count, idx in sorted(counts, reverse=True):
            base = idx * 3
            if base + 2 >= len(pal):
                continue
            r, g, b = pal[base] / 255.0, pal[base + 1] / 255.0, pal[base + 2] / 255.0
            h, l, s = colorsys.rgb_to_hls(r, g, b)
            candidates.append((count, h, l, s, (pal[base], pal[base + 1], pal[base + 2])))

        if not candidates:
            return dict(DEFAULT_PALETTE)

        # Pick dominant hue for background, most vibrant hue for lyrics/accent
        _, dom_h, _, dom_s, _ = candidates[0]
        vibrant = max(candidates, key=lambda c: c[3] * (0.4 + 0.6 * (1.0 - abs(c[2] - 0.5))))
        _, vib_h, _, vib_s, vib_rgb = vibrant

        bg_s = min(0.65, max(0.18, dom_s * 0.85)) if dom_s > 0.03 else 0.0
        bg_hex = _hsl_to_hex(dom_h, bg_s, 0.09)

        fg_s = min(0.35, vib_s * 0.45)
        fg_hex = _hsl_to_hex(vib_h, fg_s, 0.90)

        lyr_s = min(0.95, max(0.45, vib_s * 1.15)) if vib_s > 0.03 else 0.0
        lyr_hex = _hsl_to_hex(vib_h, lyr_s, 0.78)

        acc_s = min(0.95, max(0.50, vib_s * 1.1)) if vib_s > 0.03 else 0.0
        acc_hex = _hsl_to_hex(vib_h, acc_s, 0.65)
        ar, ag, ab = colorsys.hls_to_rgb(vib_h, 0.74, lyr_s)

        return {
            "bg": bg_hex,
            "fg": fg_hex,
            "lyrics": lyr_hex,
            "accent": acc_hex,
            "rgb": [int(ar * 255), int(ag * 255), int(ab * 255)],
        }
    except Exception:
        return dict(DEFAULT_PALETTE)


async def _fetch_cleaned_itunes_metadata(title: str, artist: str) -> Optional[dict]:
    clean_t = re.sub(r"\(.*?\)|\[.*?\]", "", title or "")
    clean_t = re.sub(
        r"\s*[-|—]\s*(remastered|radio edit|live|single version|slowed(\s*(and|&|\+)\s*reverb)?|reverb|sped\s*up|nightcore|instrumental|acoustic|karaoke|lofi|8d(\s*audio)?|tiktok.*|official.*|audio|feat\..*).*",
        "",
        clean_t,
        flags=re.I,
    ).strip() or (title or "").strip()
    clean_a = (artist or "").split(",")[0].strip()
    meta = await fetch_itunes_track_metadata(clean_t, clean_a)
    if (not meta or not meta.get("artwork_bytes")) and (clean_t != title or clean_a):
        meta2 = await fetch_itunes_track_metadata(clean_t, "")
        if meta2 and (not meta or meta2.get("artwork_bytes")):
            meta = meta2
    return meta


class SpotifyMediaTracker:
    """
    Reads live playback metadata and millisecond-accurate playback position
    directly from Windows Global System Media Transport Controls (GSMTC).
    Works with Spotify Desktop App, Spotify Web (Edge/Chrome), YouTube Music, etc.
    """

    def __init__(self):
        self.title: str = ""
        self.artist: str = ""
        self.album: str = ""
        self.source_app: str = ""
        self.source_exe: str = ""
        self.is_playing: bool = False
        self.duration_sec: float = 0.0
        self._anchor_pos_sec: float = 0.0
        self._anchor_wall_ts: float = time.monotonic()
        self.last_error: Optional[str] = None
        self._manager = None
        self._manager_request = None
        self._manager_request_started = 0.0
        self._manager_retry_at = 0.0
        self._manager_fail_streak = 0
        self._session = None
        self._playback_controls: dict[str, bool] = {}
        self.source_mode: str = "idle"
        self.sync_accuracy: str = "none"
        self._bridge_state: Optional[dict] = None
        self._bridge_updated_at: float = 0.0
        self._last_fallback_scan_at: float = 0.0
        self._last_fallback_result: Optional[dict] = None
        self._fallback_meta_task: Optional[asyncio.Task] = None
        self._fallback_meta_track_id: str = ""
        self._fallback_meta_cache: OrderedDict[str, dict] = OrderedDict()
        self._duration_estimated: bool = False
        self._empty_polls: int = 0
        self._empty_since: Optional[float] = None
        self._last_metadata_at: float = 0.0
        self._last_raw_pos: float = -1.0
        self._last_lut_ts: float = 0.0
        self.palette: dict = dict(DEFAULT_PALETTE)
        self.thumbnail_bytes: Optional[bytes] = None
        self.thumbnail_track_id: str = ""
        self._palette_track_id: str = ""
        self._palette_retry_at: float = 0.0
        self._palette_task: Optional[asyncio.Task] = None

    @property
    def track_id(self) -> str:
        if not self.title:
            return ""
        return f"{self.artist.strip().lower()}::{self.title.strip().lower()}"

    @property
    def position_sec(self) -> float:
        if not self.is_playing:
            return self._anchor_pos_sec
        elapsed = max(0.0, time.monotonic() - self._anchor_wall_ts)
        pos = self._anchor_pos_sec + elapsed
        if self.duration_sec > 0:
            pos = min(self.duration_sec, pos)
        return pos

    def update_bridge_state(self, data: dict):
        if not isinstance(data, dict) or not str(data.get("title") or "").strip():
            return
        if not _is_spotify_bridge_payload(data):
            return
        cleaned = dict(data)
        cleaned["duration_sec"] = max(0.0, _safe_float(data.get("duration_sec"), 0.0))
        cleaned["position_sec"] = max(0.0, _safe_float(data.get("position_sec"), 0.0))
        self._bridge_state = cleaned
        self._bridge_updated_at = time.monotonic()

    async def shutdown(self):
        self._manager_request = None
        for task in (self._palette_task, self._fallback_meta_task):
            if task and not task.done():
                task.cancel()
                try:
                    await task
                except (asyncio.CancelledError, Exception):
                    pass
        self._palette_task = None
        self._fallback_meta_task = None

    async def _fallback_or_clear(self, manager_err: Optional[str]) -> dict:
        fb_snap = await self._poll_fallback_sources(manager_err)
        if fb_snap is not None:
            self._empty_since = None
            return fb_snap
        now = time.monotonic()
        if self.title:
            if self._empty_since is None:
                self._empty_since = now
            if now - self._empty_since < 2.0:
                self.last_error = manager_err
                return self.snapshot()
        self._clear_active_track()
        self.last_error = manager_err
        return self.snapshot()

    def _clear_active_track(self):
        self._session = None
        self._playback_controls = {}
        self.source_mode = "idle"
        self.sync_accuracy = "none"
        if self._palette_task and not self._palette_task.done():
            self._palette_task.cancel()
        if self._fallback_meta_task and not self._fallback_meta_task.done():
            self._fallback_meta_task.cancel()
        self.title = ""
        self.artist = ""
        self.album = ""
        self.source_app = ""
        self.source_exe = ""
        self.duration_sec = 0.0
        self._duration_estimated = False
        self.is_playing = False
        self._anchor_pos_sec = 0.0
        self._last_raw_pos = -1.0
        self._last_lut_ts = 0.0
        self._palette_track_id = ""
        self._fallback_meta_track_id = ""
        self.thumbnail_bytes = None
        self.thumbnail_track_id = ""
        self.palette = dict(DEFAULT_PALETTE)

    async def _poll_fallback_sources(self, manager_err: Optional[str]) -> Optional[dict]:
        """
        Attempts Layer 2 (Chrome/Edge Bridge) and Layer 3 (Verified Window Title + CoreAudio)
        when Windows GSMTC is timed out or reports no active session.
        """
        now_mono = time.monotonic()
        bridge_fresh = (
            self._bridge_state is not None
            and (now_mono - self._bridge_updated_at) <= 6.5
            and _is_spotify_bridge_payload(self._bridge_state)
        )

        if bridge_fresh:
            b = self._bridge_state
            new_title = str(b.get("title") or "").strip()
            new_artist = str(b.get("artist") or "").strip()
            new_album = str(b.get("album") or "").strip()
            source_app = str(b.get("source_app") or "Spotify Web").strip()
            source_exe = _exe_for_app_id(source_app) or "chrome.exe"
            playing = bool(b.get("is_playing", False))
            dur = max(0.0, _safe_float(b.get("duration_sec"), 0.0))
            pos = max(0.0, _safe_float(b.get("position_sec"), 0.0))
            art_url = str(b.get("artwork_url") or "").strip()
            mode = "bridge"
            accuracy = "exact"
        else:
            if now_mono - self._last_fallback_scan_at >= 1.0:
                self._last_fallback_scan_at = now_mono
                loop = asyncio.get_running_loop()
                self._last_fallback_result = await loop.run_in_executor(None, probe_fallback_media)
            fb = self._last_fallback_result
            if not fb:
                return None
            new_title = fb["title"]
            new_artist = fb["artist"]
            new_album = ""
            source_app = fb["source_app"]
            source_exe = fb.get("exe_name") or _exe_for_app_id(source_app)
            playing = bool(fb["is_playing"])
            dur = 0.0
            pos = 0.0
            art_url = ""
            mode = "fallback"
            accuracy = "estimated"

        track_changed = (new_title != self.title) or (new_artist != self.artist)
        was_playing = self.is_playing
        prev_mode = self.source_mode
        cur_est = self.position_sec

        self._session = None
        self._playback_controls = {
            "play": True,
            "pause": True,
            "toggle": True,
            "next": True,
            "previous": True,
        }
        self.source_mode = mode
        self.sync_accuracy = accuracy
        self.title = new_title
        self.artist = new_artist
        if new_album:
            self.album = new_album
        elif track_changed:
            self.album = ""
        self.source_app = source_app
        self.source_exe = source_exe
        self.is_playing = playing
        if dur > 0:
            self.duration_sec = dur
            self._duration_estimated = False
        elif track_changed:
            self.duration_sec = 0.0
            self._duration_estimated = False

        if mode == "bridge":
            diff = pos - cur_est
            if track_changed or prev_mode != "bridge" or not playing or (playing and not was_playing) or abs(diff) > 0.35:
                self._anchor_pos_sec = pos
                self._anchor_wall_ts = now_mono
        else:
            if track_changed or prev_mode not in ("fallback", "bridge", "gsmtc"):
                self._anchor_pos_sec = 0.0
                self._anchor_wall_ts = now_mono
            elif prev_mode == "gsmtc":
                self._anchor_pos_sec = max(0.0, cur_est)
                self._anchor_wall_ts = now_mono
            elif not playing or (playing and not was_playing):
                self._anchor_pos_sec = cur_est
                self._anchor_wall_ts = now_mono

        if track_changed:
            if self._palette_task and not self._palette_task.done():
                self._palette_task.cancel()
            if self._fallback_meta_task and not self._fallback_meta_task.done():
                self._fallback_meta_task.cancel()
            self.palette = dict(DEFAULT_PALETTE)
            self.thumbnail_bytes = None
            self.thumbnail_track_id = ""
            self._palette_track_id = ""
            self._fallback_meta_track_id = ""

        tid = self.track_id
        if tid:
            cached = self._fallback_meta_cache.get(tid)
            if cached:
                self._fallback_meta_cache.move_to_end(tid)
                if cached.get("album") and not self.album:
                    self.album = cached["album"]
                if cached.get("duration_sec") and (self.duration_sec <= 0 or self._duration_estimated):
                    self.duration_sec = float(cached["duration_sec"])
                    self._duration_estimated = False
                if cached.get("artwork_bytes") and self.thumbnail_track_id != tid:
                    self.thumbnail_bytes = cached["artwork_bytes"]
                    self.thumbnail_track_id = tid
                    self._palette_track_id = tid
                    self.palette = cached.get("palette") or dict(DEFAULT_PALETTE)
            elif self._fallback_meta_track_id != tid and (self._fallback_meta_task is None or self._fallback_meta_task.done()):
                self._fallback_meta_track_id = tid
                self._fallback_meta_task = asyncio.create_task(
                    self._load_fallback_metadata(tid, new_title, new_artist, art_url)
                )

        self.last_error = manager_err
        return self.snapshot()

    async def _load_fallback_metadata(self, tid: str, title: str, artist: str, art_url: str = ""):
        try:
            raw_art: Optional[bytes] = None
            album = ""
            dur = 0.0
            if art_url:
                if art_url.startswith("data:image/") and ";base64," in art_url:
                    try:
                        b64_part = art_url.split(";base64,", 1)[1]
                        decoded = base64.b64decode(b64_part, validate=False)
                        if 0 < len(decoded) <= 8_000_000:
                            raw_art = decoded
                    except Exception:
                        raw_art = None
                elif art_url.startswith(("https://", "http://")):
                    try:
                        timeout = aiohttp.ClientTimeout(total=4.0)
                        async with aiohttp.ClientSession(timeout=timeout, trust_env=True) as session:
                            async with session.get(art_url) as resp:
                                if resp.status == 200:
                                    chunk = await resp.content.read(8_000_001)
                                    if 0 < len(chunk) <= 8_000_000:
                                        raw_art = chunk
                    except Exception:
                        raw_art = None

            meta = await _fetch_cleaned_itunes_metadata(title, artist)
            if meta:
                album = meta.get("album") or ""
                dur = _safe_float(meta.get("duration_sec"), 0.0)
                if raw_art is None:
                    raw_art = meta.get("artwork_bytes")

            pal = dict(DEFAULT_PALETTE)
            if raw_art:
                loop = asyncio.get_running_loop()
                pal = await loop.run_in_executor(None, _extract_palette_from_bytes, raw_art)

            if album or dur > 0 or raw_art:
                self._fallback_meta_cache[tid] = {
                    "album": album,
                    "duration_sec": dur,
                    "artwork_bytes": raw_art,
                    "palette": pal,
                }
                self._fallback_meta_cache.move_to_end(tid)
                while len(self._fallback_meta_cache) > 32:
                    self._fallback_meta_cache.popitem(last=False)
            if tid == self.track_id:
                if album and not self.album:
                    self.album = album
                if dur > 0 and (self.duration_sec <= 0 or self._duration_estimated):
                    self.duration_sec = dur
                    self._duration_estimated = False
                if raw_art:
                    self.thumbnail_bytes = raw_art
                    self.thumbnail_track_id = tid
                    self.palette = pal
                    self._palette_track_id = tid
        except asyncio.CancelledError:
            pass
        except Exception:
            pass

    async def poll(self) -> dict:
        if not HAS_GSMTC:
            return await self._fallback_or_clear("winrt-windows-media-control not installed.")
        try:
            if self._manager is None:
                # Poll the native operation instead of awaiting it: the WinRT
                # projection may never finish cancellation in asyncio.wait_for.
                now = time.monotonic()
                if self._manager_request is None:
                    if now < self._manager_retry_at:
                        return await self._fallback_or_clear(self.last_error)
                    self._manager_request = MediaManager.request_async()
                    self._manager_request_started = now
                operation = self._manager_request
                status = int(operation.status)
                if status == 0:
                    if now - self._manager_request_started >= MANAGER_TIMEOUT_SEC:
                        try:
                            operation.cancel()
                        except Exception:
                            pass
                        self._manager_request = None
                        self._manager_fail_streak += 1
                        backoff = min(MANAGER_BACKOFF_MAX, 3.0 * (2 ** min(5, self._manager_fail_streak - 1)))
                        self._manager_retry_at = now + backoff
                        return await self._fallback_or_clear("Windows media manager request timed out; using fallback")
                    if self.source_mode in ("bridge", "fallback") or self._bridge_state is not None:
                        return await self._fallback_or_clear(self.last_error)
                    return self.snapshot()
                self._manager_request = None
                if status != 1:
                    self._manager_fail_streak += 1
                    backoff = min(MANAGER_BACKOFF_MAX, 3.0 * (2 ** min(5, self._manager_fail_streak - 1)))
                    self._manager_retry_at = now + backoff
                    return await self._fallback_or_clear("Windows media manager request failed; retrying")
                self._manager = operation.get_results()
                if self._manager is None:
                    self._manager_fail_streak += 1
                    self._manager_retry_at = now + 5.0
                    return await self._fallback_or_clear("Windows media manager returned empty handle")
                self._manager_fail_streak = 0

            sessions = list(self._manager.get_sessions() or [])
            try:
                current = self._manager.get_current_session()
            except Exception:
                current = None

            cur_app = ""
            cur_playing = False
            if current is not None:
                try:
                    cur_app = (current.source_app_user_model_id or "").lower()
                    cur_info = current.get_playback_info()
                    cur_playing = bool(cur_info and cur_info.playback_status == PlaybackStatus.PLAYING)
                except Exception:
                    current = None

            # A closed or changing session can throw while its neighbours remain valid.
            # Accept ONLY Spotify Desktop apps and browser sessions (which are strictly validated below).
            candidates = []
            has_current_in_list = False
            for session in sessions:
                try:
                    app_id = (session.source_app_user_model_id or "").lower()
                    if "spotify" not in app_id and not _is_browser_app_id(app_id):
                        continue
                    info = session.get_playback_info()
                    playing = bool(info and info.playback_status == PlaybackStatus.PLAYING)
                    is_cur = current is not None and (
                        session == current or (cur_app and app_id == cur_app and playing == cur_playing)
                    )
                    if is_cur:
                        has_current_in_list = True
                    candidates.append((session, app_id, playing, is_cur))
                except Exception:
                    continue
            if current is not None and not has_current_in_list:
                if "spotify" in cur_app or _is_browser_app_id(cur_app):
                    candidates.append((current, cur_app, cur_playing, True))

            ordered_candidates = []
            seen_ids = set()

            def _push_cand(cand):
                if cand is not None and id(cand) not in seen_ids:
                    seen_ids.add(id(cand))
                    ordered_candidates.append(cand)

            for session, app, playing, _ in candidates:
                if playing and "spotify" in app:
                    _push_cand(session)
            for session, _, playing, is_cur in candidates:
                if playing and is_cur:
                    _push_cand(session)
            for session, _, playing, _ in candidates:
                if playing:
                    _push_cand(session)
            for session, app, _, _ in candidates:
                if "spotify" in app:
                    _push_cand(session)
            for session, _, _, is_cur in candidates:
                if is_cur:
                    _push_cand(session)
            for session, _, _, _ in candidates:
                _push_cand(session)

            now_mono_scan = time.monotonic()
            need_browser_titles = any("spotify" not in app for _, app, _, _ in candidates)
            browser_titles = None
            if need_browser_titles and ordered_candidates:
                loop = asyncio.get_running_loop()
                browser_titles = await loop.run_in_executor(None, list_browser_window_titles)

            chosen = None
            props = None
            pb = None
            tl = None
            last_cand_err = None
            bridge_ok = (
                self._bridge_state is not None
                and (now_mono_scan - self._bridge_updated_at) <= 6.5
                and _is_spotify_bridge_payload(self._bridge_state)
            )
            b_title = str((self._bridge_state or {}).get("title") or "").strip().lower()
            b_artist = str((self._bridge_state or {}).get("artist") or "").strip().lower()

            for cand_session in ordered_candidates:
                try:
                    c_props = await _await_winrt_op(cand_session.try_get_media_properties_async(), 1.0)
                    c_app = cand_session.source_app_user_model_id or ""
                    c_title = (c_props.title or "").strip() if c_props else ""
                    c_artist = (c_props.artist or "").strip() if c_props else ""
                    c_album = (c_props.album_title or "").strip() if c_props else ""
                    is_bridge_match = bool(
                        bridge_ok and c_title and c_title.lower() == b_title and (not b_artist or c_artist.lower() == b_artist)
                    )
                    transient_skip = (
                        not c_title
                        and self.title
                        and c_app == self.source_app
                        and (now_mono_scan - self._last_metadata_at) < 2.0
                    )
                    if not transient_skip and not is_allowed_spotify_gsmtc_session(
                        c_app, c_title, c_artist, c_album,
                        browser_titles=browser_titles,
                        bridge_match=is_bridge_match,
                    ):
                        continue
                    c_pb = cand_session.get_playback_info()
                    c_tl = cand_session.get_timeline_properties()
                    chosen, props, pb, tl = cand_session, c_props, c_pb, c_tl
                    break
                except Exception as exc:
                    last_cand_err = exc
                    continue

            if chosen is None:
                if last_cand_err is not None:
                    raise last_cand_err
                fb_snap = await self._poll_fallback_sources(None)
                if fb_snap is not None and fb_snap.get("is_playing"):
                    self._empty_since = None
                    return fb_snap
                now = time.monotonic()
                if self.title:
                    if self._empty_since is None:
                        self._empty_since = now
                    # Session lists can briefly be empty while Windows switches tracks.
                    if now - self._empty_since < 2.0:
                        return self.snapshot()
                self._empty_since = None
                if fb_snap is not None:
                    return fb_snap
                self._clear_active_track()
                return self.snapshot()

            self._empty_polls = 0
            self._empty_since = None
            self._session = chosen
            self.source_exe = _exe_for_app_id(chosen.source_app_user_model_id or "")
            controls = getattr(pb, "controls", None)
            self._playback_controls = {
                "play": bool(getattr(controls, "is_play_enabled", False)),
                "pause": bool(getattr(controls, "is_pause_enabled", False)),
                "toggle": bool(getattr(controls, "is_play_pause_toggle_enabled", False)),
                "next": bool(getattr(controls, "is_next_enabled", False)),
                "previous": bool(getattr(controls, "is_previous_enabled", False)),
            }
            tl = chosen.get_timeline_properties()

            new_title = (props.title or "").strip() if props else ""
            new_artist = (props.artist or "").strip() if props else ""
            new_album = (props.album_title or "").strip() if props else ""
            source_app = chosen.source_app_user_model_id or ""
            now_metadata = time.monotonic()
            if new_title:
                self._last_metadata_at = now_metadata
            elif (self.title and source_app == self.source_app
                  and now_metadata - self._last_metadata_at < 2.0):
                # Some media players briefly publish empty metadata during track changes.
                new_title, new_artist, new_album = self.title, self.artist, self.album
            self.source_app = source_app

            playing = bool(pb and pb.playback_status == PlaybackStatus.PLAYING)

            dur = tl.end_time.total_seconds() if (tl and tl.end_time) else 0.0
            raw_pos = tl.position.total_seconds() if (tl and tl.position) else 0.0

            # Compensate for time elapsed since Windows recorded timeline.last_updated_time
            now_mono = time.monotonic()
            adjusted_pos = raw_pos
            lut_ts = 0.0
            if tl and tl.last_updated_time:
                try:
                    lut = tl.last_updated_time
                    lut_ts = lut.timestamp()
                    if playing:
                        now_utc = datetime.datetime.now(datetime.timezone.utc)
                        delta = (now_utc - lut).total_seconds()
                        max_delta = max(600.0, dur + 30.0)
                        if -0.5 <= delta < max_delta:
                            adjusted_pos = raw_pos + max(0.0, delta)
                except Exception:
                    pass

            track_changed = (new_title != self.title) or (new_artist != self.artist)
            tl_updated = (abs(raw_pos - self._last_raw_pos) > 0.05) or (abs(lut_ts - self._last_lut_ts) > 0.05)
            self._last_raw_pos = raw_pos
            self._last_lut_ts = lut_ts

            was_playing = self.is_playing
            cur_est = self.position_sec

            if playing and not was_playing and tl and tl.last_updated_time:
                try:
                    lut_delta = (datetime.datetime.now(datetime.timezone.utc) - tl.last_updated_time).total_seconds()
                    if lut_delta > 2.5 and abs(raw_pos - self._anchor_pos_sec) < 0.2:
                        adjusted_pos = raw_pos
                except Exception:
                    pass

            self.title = new_title
            self.artist = new_artist
            self.album = new_album
            self.duration_sec = max(0.0, dur)
            self._duration_estimated = False
            self.is_playing = playing
            self.source_mode = "gsmtc"
            self.sync_accuracy = "exact"

            # Snap anchor on track change, pause/resume, or a real GSMTC timeline update with >0.15s drift
            diff = adjusted_pos - cur_est
            if track_changed or not playing or (playing and not was_playing) or (tl_updated and abs(diff) > 0.15):
                self._anchor_pos_sec = max(0.0, adjusted_pos)
                self._anchor_wall_ts = now_mono
            elif tl_updated and abs(diff) > 0.04:
                self._anchor_pos_sec = max(0.0, cur_est + diff * 0.3)
                self._anchor_wall_ts = now_mono

            if track_changed:
                if self._palette_task and not self._palette_task.done():
                    self._palette_task.cancel()
                self.palette = dict(DEFAULT_PALETTE)
                self.thumbnail_bytes = None
                self.thumbnail_track_id = ""
                self._palette_track_id = ""
                self._palette_retry_at = 0.0

            if (
                self.track_id
                and self._palette_track_id != self.track_id
                and now_mono >= self._palette_retry_at
                and (self._palette_task is None or self._palette_task.done())
            ):
                self._palette_retry_at = now_mono + 1.5
                self._palette_task = asyncio.create_task(self._update_palette_bg(self.track_id, props))

            self.last_error = None
        except Exception as e:
            err_msg = str(e) or ("Windows media manager request timed out" if isinstance(e, asyncio.TimeoutError) else type(e).__name__)
            self._manager = None
            self._manager_request = None
            self._manager_fail_streak += 1
            self._manager_retry_at = time.monotonic() + min(MANAGER_BACKOFF_MAX, 3.0 * (2 ** min(5, self._manager_fail_streak - 1)))
            self._session = None
            self._playback_controls = {}
            return await self._fallback_or_clear(err_msg)
        return self.snapshot()

    async def control(self, command: str) -> dict:
        """Send a transport command via GSMTC session or hardware media-key fallback."""
        methods = {
            "play": "try_play_async",
            "pause": "try_pause_async",
            "toggle": "try_toggle_play_pause_async",
            "next": "try_skip_next_async",
            "previous": "try_skip_previous_async",
        }
        method = methods.get(command)
        if method is None:
            return {"ok": False, "error": "Unknown playback command"}
        session = self._session
        if session is None:
            if self.source_mode in ("bridge", "fallback") and self.title:
                if command == "play" and self.is_playing:
                    return {"ok": True, "error": None}
                if command == "pause" and not self.is_playing:
                    return {"ok": True, "error": None}
                loop = asyncio.get_running_loop()
                return await loop.run_in_executor(None, send_media_key_fallback, command)
            return {"ok": False, "error": "No media session available"}
        if not self._playback_controls.get(command, False):
            return {"ok": False, "error": "Playback command is not supported by this media session"}
        try:
            ok = bool(await _await_winrt_op(getattr(session, method)(), 2.0))
            return {"ok": ok, "error": None if ok else "Media app declined the command"}
        except (Exception, asyncio.TimeoutError) as exc:
            return {"ok": False, "error": f"Media control failed: {exc}"}

    async def _update_palette_bg(self, tid: str, props):
        try:
            loop = asyncio.get_running_loop()
            res = await self._read_thumbnail_palette(props)
            pal = None
            raw_art = None
            need_hd = False

            if res is not None:
                pal, raw_gsmtc = res
                complete, w, h = await loop.run_in_executor(None, _inspect_thumbnail_bytes, raw_gsmtc)
                if complete and max(w, h) >= 480:
                    raw_art = raw_gsmtc
                else:
                    # Low-res or truncated GSMTC thumbnail: upgrade via HD 1200x1200 iTunes art.
                    need_hd = True
                    if complete:
                        raw_art = raw_gsmtc
            else:
                need_hd = True

            if need_hd and tid == self.track_id and self.title:
                cached = self._fallback_meta_cache.get(tid)
                if cached and cached.get("artwork_bytes"):
                    hd_bytes = cached["artwork_bytes"]
                    hd_complete, _, _ = await loop.run_in_executor(None, _inspect_thumbnail_bytes, hd_bytes)
                    if hd_complete:
                        raw_art = hd_bytes
                        pal = cached.get("palette") or pal or await loop.run_in_executor(None, _extract_palette_from_bytes, hd_bytes)
                else:
                    meta = await _fetch_cleaned_itunes_metadata(self.title, self.artist)
                    if meta and meta.get("artwork_bytes"):
                        hd_bytes = meta["artwork_bytes"]
                        hd_complete, _, _ = await loop.run_in_executor(None, _inspect_thumbnail_bytes, hd_bytes)
                        if hd_complete:
                            hd_pal = await loop.run_in_executor(None, _extract_palette_from_bytes, hd_bytes)
                            self._fallback_meta_cache[tid] = {
                                "album": meta.get("album") or "",
                                "duration_sec": _safe_float(meta.get("duration_sec"), 0.0),
                                "artwork_bytes": hd_bytes,
                                "palette": hd_pal,
                            }
                            self._fallback_meta_cache.move_to_end(tid)
                            while len(self._fallback_meta_cache) > 32:
                                self._fallback_meta_cache.popitem(last=False)
                            raw_art = hd_bytes
                            pal = hd_pal

            if pal is not None and raw_art is not None and tid == self.track_id:
                self.palette = pal
                self.thumbnail_bytes = raw_art
                self.thumbnail_track_id = tid
                self._palette_track_id = tid
            elif tid == self.track_id:
                if pal is not None:
                    self.palette = pal
                self._palette_retry_at = time.monotonic() + 8.0
        except asyncio.CancelledError:
            pass
        except Exception:
            pass

    async def _read_thumbnail_palette(self, props) -> Optional[tuple[dict, bytes]]:
        if not props or not getattr(props, "thumbnail", None) or DataReader is None:
            return None
        stream = None
        try:
            stream = await _await_winrt_op(props.thumbnail.open_read_async(), 2.0)
            size = int(getattr(stream, "size", 0) or 0)
            if size <= 0 or size > 8_000_000:
                return None
            chunks = bytearray()
            while len(chunks) < size:
                remaining = size - len(chunks)
                reader = DataReader(stream.get_input_stream_at(len(chunks)))
                try:
                    loaded = await _await_winrt_op(reader.load_async(remaining), 2.0)
                    if not loaded or loaded <= 0:
                        break
                    buf = bytearray(loaded)
                    reader.read_bytes(buf)
                    chunks.extend(buf)
                finally:
                    try:
                        reader.close()
                    except Exception:
                        pass
            if not chunks:
                return None
            raw = bytes(chunks)
            loop = asyncio.get_running_loop()
            pal = await loop.run_in_executor(None, _extract_palette_from_bytes, raw)
            return (pal, raw)
        except Exception:
            return None
        finally:
            if stream is not None:
                try:
                    stream.close()
                except Exception:
                    pass

    def snapshot(self) -> dict:
        return {
            "track_id": self.track_id,
            "title": self.title,
            "artist": self.artist,
            "album": self.album,
            "source_app": self.source_app,
            "is_playing": self.is_playing,
            "position_sec": round(self.position_sec, 3),
            "duration_sec": round(self.duration_sec, 2),
            "palette": self.palette,
            "has_thumbnail": bool(self.thumbnail_bytes and self.thumbnail_track_id == self.track_id),
            "controls": dict(self._playback_controls),
            "source_mode": self.source_mode,
            "sync_accuracy": self.sync_accuracy,
            "error": self.last_error,
        }
