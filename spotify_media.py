import asyncio
import colorsys
import datetime
import io
import time
from typing import Optional

try:
    from PIL import Image
    HAS_PIL = True
except Exception:
    Image = None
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

        bg_s = min(0.65, max(0.18, dom_s * 0.85)) if dom_s > 0.08 else 0.0
        bg_hex = _hsl_to_hex(dom_h, bg_s, 0.09)

        fg_s = min(0.35, vib_s * 0.45)
        fg_hex = _hsl_to_hex(vib_h, fg_s, 0.90)

        lyr_s = min(0.95, max(0.45, vib_s * 1.15)) if vib_s > 0.08 else 0.0
        lyr_hex = _hsl_to_hex(vib_h, lyr_s, 0.78)

        acc_s = min(0.95, max(0.50, vib_s * 1.1)) if vib_s > 0.08 else 0.0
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
        self.is_playing: bool = False
        self.duration_sec: float = 0.0
        self._anchor_pos_sec: float = 0.0
        self._anchor_wall_ts: float = time.monotonic()
        self.last_error: Optional[str] = None
        self._manager = None
        self._empty_polls: int = 0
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

    async def poll(self) -> dict:
        if not HAS_GSMTC:
            self.last_error = "winrt-windows-media-control not installed."
            return self.snapshot()
        try:
            if self._manager is None:
                self._manager = await asyncio.wait_for(MediaManager.request_async(), timeout=1.2)

            sessions = list(self._manager.get_sessions() or [])
            chosen = None

            # 1. Prefer an actively PLAYING Spotify session
            for s in sessions:
                app_id = (s.source_app_user_model_id or "").lower()
                pb_s = s.get_playback_info()
                if "spotify" in app_id and pb_s and pb_s.playback_status == PlaybackStatus.PLAYING:
                    chosen = s
                    break

            # 2. Otherwise prefer the current session if it's PLAYING, or any PLAYING session
            if chosen is None:
                cur = self._manager.get_current_session()
                if cur is not None:
                    pb_c = cur.get_playback_info()
                    if pb_c and pb_c.playback_status == PlaybackStatus.PLAYING:
                        chosen = cur
            if chosen is None:
                for s in sessions:
                    pb_s = s.get_playback_info()
                    if pb_s and pb_s.playback_status == PlaybackStatus.PLAYING:
                        chosen = s
                        break

            # 3. Fallback to paused Spotify or current session
            if chosen is None:
                for s in sessions:
                    if "spotify" in (s.source_app_user_model_id or "").lower():
                        chosen = s
                        break
            if chosen is None:
                chosen = self._manager.get_current_session()

            if chosen is None:
                self._empty_polls += 1
                if self._empty_polls >= 10:
                    self._manager = None
                    self._empty_polls = 0
                if self._palette_task and not self._palette_task.done():
                    self._palette_task.cancel()
                self.title = ""
                self.artist = ""
                self.album = ""
                self.source_app = ""
                self.duration_sec = 0.0
                self.is_playing = False
                self._anchor_pos_sec = 0.0
                self._last_raw_pos = -1.0
                self._last_lut_ts = 0.0
                self._palette_track_id = ""
                self.thumbnail_bytes = None
                self.thumbnail_track_id = ""
                self.palette = dict(DEFAULT_PALETTE)
                return self.snapshot()
            self._empty_polls = 0

            props = await asyncio.wait_for(chosen.try_get_media_properties_async(), timeout=1.0)
            pb = chosen.get_playback_info()
            tl = chosen.get_timeline_properties()

            new_title = (props.title or "").strip() if props else ""
            new_artist = (props.artist or "").strip() if props else ""
            new_album = (props.album_title or "").strip() if props else ""
            self.source_app = chosen.source_app_user_model_id or ""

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
            self.is_playing = playing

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
            self.last_error = str(e)
            self._manager = None
        return self.snapshot()

    async def _update_palette_bg(self, tid: str, props):
        try:
            res = await self._read_thumbnail_palette(props)
            if res is not None and tid == self.track_id:
                pal, raw = res
                self.palette = pal
                self.thumbnail_bytes = raw
                self.thumbnail_track_id = tid
                self._palette_track_id = tid
        except asyncio.CancelledError:
            pass
        except Exception:
            pass

    async def _read_thumbnail_palette(self, props) -> Optional[tuple[dict, bytes]]:
        if not props or not getattr(props, "thumbnail", None) or DataReader is None:
            return None
        stream = None
        reader = None
        try:
            stream = await asyncio.wait_for(props.thumbnail.open_read_async(), timeout=1.0)
            size = int(getattr(stream, "size", 0) or 0)
            if size <= 0 or size > 8_000_000:
                return None
            reader = DataReader(stream.get_input_stream_at(0))
            loaded = await asyncio.wait_for(reader.load_async(size), timeout=1.0)
            if loaded <= 0:
                return None
            buf = bytearray(loaded)
            reader.read_bytes(buf)
            raw = bytes(buf)
            loop = asyncio.get_running_loop()
            pal = await loop.run_in_executor(None, _extract_palette_from_bytes, raw)
            return (pal, raw)
        except Exception:
            return None
        finally:
            for obj in (reader, stream):
                if obj is not None:
                    try:
                        obj.close()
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
            "error": self.last_error,
        }
