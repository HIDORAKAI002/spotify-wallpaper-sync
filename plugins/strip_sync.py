import asyncio
import colorsys
import time
from typing import Callable, Optional

try:
    from bleak import BleakClient, BleakScanner
    HAS_BLE = True
except Exception:
    BleakClient = None
    BleakScanner = None
    HAS_BLE = False


PROTOCOLS: dict[str, dict] = {
    "melk_oa": {
        "label": "MELK-OA / Lotus Lamp",
        "write_uuid": "0000fff3-0000-1000-8000-00805f9b34fb",
    },
    "elk_bledom": {
        "label": "ELK-BLEDOM Classic",
        "write_uuid": "0000fff3-0000-1000-8000-00805f9b34fb",
    },
    "triones": {
        "label": "Triones / HappyLighting",
        "write_uuid": "0000ffd9-0000-1000-8000-00805f9b34fb",
    },
    "magichome": {
        "label": "Magic Home / Zengge",
        "write_uuid": "0000ffe9-0000-1000-8000-00805f9b34fb",
    },
}

VALID_COLOR_ORDERS = {"RGB", "GRB", "BRG", "RBG", "GBR", "BGR"}
_LED_NAME_KEYWORDS = ("melk", "elk", "lotus", "led", "bledom", "triones", "happy", "magic", "zengge", "qhm")
_FALLBACK_WRITE_TAGS = ("fff3", "ffd9", "ffe9", "ffe1")


def infer_protocol(device_name: str) -> str:
    low = (device_name or "").strip().lower()
    if "triones" in low or "happy" in low:
        return "triones"
    if "lednet" in low or "zengge" in low or "magic" in low:
        return "magichome"
    if "elk-bledom" in low:
        return "elk_bledom"
    return "melk_oa"


def remap_rgb(r: int, g: int, b: int, order: str = "RGB") -> tuple[int, int, int]:
    ch = {"R": int(r), "G": int(g), "B": int(b)}
    norm = (order or "RGB").upper()
    if norm not in VALID_COLOR_ORDERS:
        norm = "RGB"
    return (ch[norm[0]], ch[norm[1]], ch[norm[2]])


def encode_power_packet(protocol: str, on: bool) -> bytes:
    flag = 0x01 if on else 0x00
    if protocol in ("melk_oa", "elk_bledom"):
        return bytes([0x7E, 0x04, 0x04, flag, 0x00, flag, 0xFF, 0x00, 0xEF])
    if protocol == "triones":
        return bytes([0xCC, 0x23 if on else 0x24, 0x33])
    cmd = 0x23 if on else 0x24
    cs = (0x71 + cmd + 0x0F) & 0xFF
    return bytes([0x71, cmd, 0x0F, cs])


def encode_brightness_packet(protocol: str, level: int) -> Optional[bytes]:
    lvl = max(0, min(100, int(level)))
    if protocol in ("melk_oa", "elk_bledom"):
        return bytes([0x7E, 0x04, 0x01, lvl, 0xFF, 0xFF, 0xFF, 0x00, 0xEF])
    return None


def encode_color_packet(protocol: str, r: int, g: int, b: int, color_order: str = "RGB") -> bytes:
    c1, c2, c3 = remap_rgb(
        max(0, min(255, int(r))),
        max(0, min(255, int(g))),
        max(0, min(255, int(b))),
        color_order,
    )
    if protocol == "melk_oa":
        return bytes([0x7E, 0x07, 0x05, 0x03, c1, c2, c3, 0x10, 0xEF])
    if protocol == "elk_bledom":
        return bytes([0x7E, 0x00, 0x05, 0x03, c1, c2, c3, 0x00, 0xEF])
    if protocol == "triones":
        return bytes([0x56, c1, c2, c3, 0x00, 0xF0, 0xAA])
    cs = (0x31 + c1 + c2 + c3 + 0xF0 + 0x0F) & 0xFF
    return bytes([0x31, c1, c2, c3, 0x00, 0xF0, 0x0F, cs])


def compute_edge_strip_rgb(
    edge_mode: str,
    song_time: float,
    palette_rgb: list[int] | tuple[int, int, int],
    energy: float,
    beat_strength: float,
    is_active_playback: bool,
    paused_for_fullscreen: bool = False,
) -> tuple[int, int, int]:
    """
    Mirrors Wallpaper Sync's drawEdgeLighting color math (edge="rgb" rainbow @ 30 deg/s,
    otherwise album/music palette) scaled smoothly by Spotify audio volume and beat strength.
    """
    if paused_for_fullscreen or not is_active_playback:
        return (0, 0, 0)

    mode = (edge_mode or "off").strip().lower()
    if mode == "rgb":
        hue = ((float(song_time) * 30.0) % 360.0) / 360.0
        # HSL(h, 90%, 60%) matches drawEdgeLighting's edge==="rgb" stop verbatim
        rf, gf, bf = colorsys.hls_to_rgb(hue, 0.60, 0.90)
        base_r, base_g, base_b = rf * 255.0, gf * 255.0, bf * 255.0
    else:
        pr, pg, pb = (palette_rgb or [255, 255, 255])[:3]
        base_r, base_g, base_b = float(pr), float(pg), float(pb)

    e = max(0.0, min(1.0, float(energy or 0.0)))
    b = max(0.0, min(1.0, float(beat_strength or 0.0)))
    # Perceived linear scaling tuned for LED strips: soft floor during quiet intros, full punch on drops
    scale = min(1.0, max(0.10, 0.14 + (e ** 0.85) * 0.78 + b * 0.16))
    return (
        max(0, min(255, int(round(base_r * scale)))),
        max(0, min(255, int(round(base_g * scale)))),
        max(0, min(255, int(round(base_b * scale)))),
    )


class BLELEDController:
    """Clean, coalescing BLE GATT RGB LED driver extracted from strip_lights protocol."""

    def __init__(self, on_status_change: Optional[Callable[[], None]] = None):
        self.client = None
        self.address: str = ""
        self.name: str = ""
        self.protocol: str = "melk_oa"
        self.color_order: str = "RGB"
        self.write_uuid: Optional[str] = None
        self.write_with_response: bool = False
        self.last_error: Optional[str] = None
        self.last_rgb: tuple[int, int, int] = (0, 0, 0)

        self._conn_lock = asyncio.Lock()
        self._write_lock = asyncio.Lock()
        self._last_write_ts: float = 0.0
        self._min_interval: float = 0.032  # ~31 Hz BLE GATT pacing
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._on_status_change = on_status_change

    @property
    def is_connected(self) -> bool:
        return bool(self.client and getattr(self.client, "is_connected", False) and self.write_uuid)

    async def scan(self, timeout: float = 5.0) -> list[dict]:
        if not HAS_BLE or BleakScanner is None:
            self.last_error = "Bluetooth LE library (bleak) not installed."
            return []
        try:
            self.last_error = None
            raw = await BleakScanner.discover(timeout=timeout, return_adv=True)
            devices = []
            for dev, adv in raw.values():
                name = (dev.name or getattr(adv, "local_name", None) or "Unknown Device").strip()
                low = name.lower()
                likely = any(k in low for k in _LED_NAME_KEYWORDS)
                rssi = getattr(adv, "rssi", None)
                devices.append({
                    "address": dev.address,
                    "name": name,
                    "rssi": int(rssi) if rssi is not None else -99,
                    "likely_led": likely,
                    "suggested_protocol": infer_protocol(name),
                })
            devices.sort(key=lambda d: (not d["likely_led"], -d["rssi"]))
            return devices
        except Exception as exc:
            self.last_error = str(exc) or type(exc).__name__
            return []

    def _notify_status(self):
        if not self._on_status_change:
            return
        try:
            cb = self._on_status_change
            cb()
        except Exception:
            pass

    def _handle_ble_disconnect(self, _client):
        self.write_uuid = None
        if self._loop and not self._loop.is_closed():
            self._loop.call_soon_threadsafe(self._notify_status)
        else:
            self._notify_status()

    async def connect(self, address: str, name: str = "", protocol: str = "melk_oa") -> dict:
        if not HAS_BLE or BleakClient is None:
            return {"ok": False, "error": "Bluetooth LE library (bleak) not installed."}
        async with self._conn_lock:
            await self._disconnect_unlocked()
            self._loop = asyncio.get_running_loop()
            self.address = address
            self.name = (name or address).strip()
            self.protocol = protocol if protocol in PROTOCOLS else infer_protocol(self.name)
            self.last_error = None
            try:
                client = BleakClient(
                    address,
                    timeout=14.0,
                    disconnected_callback=self._handle_ble_disconnect,
                )
                await client.connect()
                self.client = client

                preferred = PROTOCOLS[self.protocol]["write_uuid"]
                found_uuid = None
                found_resp = False
                fallback_uuid = None
                fallback_resp = False

                for svc in client.services:
                    for ch in svc.characteristics:
                        props = set(getattr(ch, "properties", []) or [])
                        can_no_resp = "write-without-response" in props
                        can_write = "write" in props
                        if not (can_no_resp or can_write):
                            continue
                        u = ch.uuid.lower()
                        if u == preferred:
                            found_uuid = ch.uuid
                            found_resp = not can_no_resp
                            break
                        if any(tag in u for tag in _FALLBACK_WRITE_TAGS) and fallback_uuid is None:
                            fallback_uuid = ch.uuid
                            fallback_resp = not can_no_resp
                    if found_uuid:
                        break

                self.write_uuid = found_uuid or fallback_uuid
                self.write_with_response = found_resp if found_uuid else fallback_resp
                if not self.write_uuid:
                    await self._disconnect_unlocked()
                    self.last_error = "Compatible RGB write characteristic not found on device."
                    return {"ok": False, "error": self.last_error}

                # Ensure hardware dimming register stays at 100% so software RGB scaling never double-dims.
                hw_bright = encode_brightness_packet(self.protocol, 100)
                await self._write_packet(encode_power_packet(self.protocol, True), force=True)
                if hw_bright:
                    await self._write_packet(hw_bright, force=True)

                self._notify_status()
                return {"ok": True, "address": self.address, "name": self.name, "protocol": self.protocol}
            except Exception as exc:
                self.last_error = str(exc) or type(exc).__name__
                await self._disconnect_unlocked()
                self._notify_status()
                return {"ok": False, "error": self.last_error}

    async def _disconnect_unlocked(self):
        client = self.client
        self.client = None
        self.write_uuid = None
        if client is not None:
            try:
                if getattr(client, "is_connected", False):
                    await asyncio.wait_for(client.disconnect(), timeout=2.0)
            except Exception:
                pass

    async def disconnect(self):
        async with self._conn_lock:
            await self._disconnect_unlocked()
            self._notify_status()

    async def _write_packet(self, payload: bytes, force: bool = False) -> bool:
        if not self.is_connected or self.write_uuid is None:
            return False
        now = time.monotonic()
        if not force and (now - self._last_write_ts) < self._min_interval:
            return False
        async with self._write_lock:
            now_locked = time.monotonic()
            if not force and (now_locked - self._last_write_ts) < self._min_interval:
                return False
            if not self.is_connected or self.write_uuid is None:
                return False
            try:
                await self.client.write_gatt_char(
                    self.write_uuid,
                    payload,
                    response=self.write_with_response,
                )
                self._last_write_ts = time.monotonic()
                return True
            except Exception as exc:
                self.last_error = str(exc) or type(exc).__name__
                return False

    async def set_power(self, on: bool) -> bool:
        return await self._write_packet(encode_power_packet(self.protocol, on), force=True)

    async def set_color(self, r: int, g: int, b: int, force: bool = False) -> bool:
        clamped = (max(0, min(255, int(r))), max(0, min(255, int(g))), max(0, min(255, int(b))))
        pkt = encode_color_packet(self.protocol, clamped[0], clamped[1], clamped[2], self.color_order)
        ok = await self._write_packet(pkt, force=force)
        if ok:
            self.last_rgb = clamped
        return ok


class StripSyncPlugin:
    """
    Separate plugin bridging Spotify Wallpaper Sync's live edge lighting & audio energy
    directly to a paired BLE RGB light strip without copying external UI/effect bloat.
    """

    def __init__(self, state_provider: Callable[[], dict], on_change: Optional[Callable[[], None]] = None):
        self._state_provider = state_provider
        self._on_change = on_change
        self.controller = BLELEDController(on_status_change=self._notify_change)

        self.enabled: bool = False
        self.auto_connect: bool = True
        self.address: str = ""
        self.name: str = ""
        self.protocol: str = "melk_oa"
        self.color_order: str = "RGB"

        self.scanning: bool = False
        self.connecting: bool = False
        self.devices: list[dict] = []
        self.plugin_source: str = "bundled"
        self.plugin_installed: bool = False

        self._task: Optional[asyncio.Task] = None
        self._scan_task: Optional[asyncio.Task] = None
        self._connect_task: Optional[asyncio.Task] = None
        self._running: bool = False

        self._smooth_energy: float = 0.0
        self._smooth_rgb: list[float] = [0.0, 0.0, 0.0]
        self._last_sent_rgb: Optional[tuple[int, int, int]] = None
        self._next_reconnect_at: float = 0.0
        self._paused_since: Optional[float] = None

    def _notify_change(self):
        if self._on_change:
            try:
                self._on_change()
            except Exception:
                pass

    def load_config(self, cfg: dict):
        if not isinstance(cfg, dict):
            return
        self.enabled = bool(cfg.get("enabled", False))
        self.auto_connect = bool(cfg.get("auto_connect", True))
        self.address = str(cfg.get("address") or "").strip()
        self.name = str(cfg.get("name") or "").strip()
        proto = str(cfg.get("protocol") or "melk_oa").strip()
        self.protocol = proto if proto in PROTOCOLS else "melk_oa"
        order = str(cfg.get("color_order") or "RGB").strip().upper()
        self.color_order = order if order in VALID_COLOR_ORDERS else "RGB"
        self.controller.address = self.address
        self.controller.name = self.name
        self.controller.protocol = self.protocol
        self.controller.color_order = self.color_order

    def export_config(self) -> dict:
        return {
            "enabled": self.enabled,
            "auto_connect": self.auto_connect,
            "address": self.address,
            "name": self.name,
            "protocol": self.protocol,
            "color_order": self.color_order,
        }

    def status_dict(self) -> dict:
        return {
            "available": HAS_BLE,
            "enabled": self.enabled,
            "auto_connect": self.auto_connect,
            "connected": self.controller.is_connected,
            "connecting": self.connecting,
            "scanning": self.scanning,
            "address": self.address or self.controller.address,
            "name": self.name or self.controller.name,
            "protocol": self.protocol,
            "color_order": self.color_order,
            "last_rgb": list(self.controller.last_rgb),
            "devices": list(self.devices),
            "error": self.controller.last_error,
            "plugin_source": self.plugin_source,
            "plugin_installed": self.plugin_installed,
        }

    def start(self):
        if self._running:
            return
        self._running = True
        self._task = asyncio.create_task(self._sync_loop())

    async def shutdown(self):
        self._running = False
        for t in (self._scan_task, self._connect_task, self._task):
            if t and not t.done():
                t.cancel()
                try:
                    await t
                except (asyncio.CancelledError, Exception):
                    pass
        self._task = None
        if self.controller.is_connected:
            try:
                await asyncio.wait_for(self.controller.set_color(0, 0, 0, force=True), timeout=0.6)
            except Exception:
                pass
        try:
            await asyncio.wait_for(self.controller.disconnect(), timeout=1.5)
        except Exception:
            pass

    def trigger_scan(self):
        if not HAS_BLE or self.scanning:
            return
        self._scan_task = asyncio.create_task(self._run_scan())

    async def _run_scan(self):
        self.scanning = True
        self._notify_change()
        try:
            self.devices = await self.controller.scan(timeout=5.0)
        finally:
            self.scanning = False
            self._notify_change()

    def trigger_connect(self, address: str = "", name: str = "", protocol: str = ""):
        if not HAS_BLE or self.connecting:
            return
        target_addr = (address or self.address).strip()
        if not target_addr:
            return
        target_name = (name or self.name or target_addr).strip()
        target_proto = protocol if protocol in PROTOCOLS else (infer_protocol(target_name) if name else self.protocol)
        self.address = target_addr
        self.name = target_name
        self.protocol = target_proto
        self.enabled = True
        self._last_sent_rgb = None
        self._connect_task = asyncio.create_task(self._run_connect(target_addr, target_name, target_proto))

    async def _run_connect(self, address: str, name: str, protocol: str):
        self.connecting = True
        self._notify_change()
        try:
            res = await self.controller.connect(address, name=name, protocol=protocol)
            if res.get("ok"):
                self._last_sent_rgb = None
                self._next_reconnect_at = 0.0
            else:
                self._next_reconnect_at = time.monotonic() + 8.0
        finally:
            self.connecting = False
            self._notify_change()

    async def disconnect_strip(self):
        self.enabled = False
        if self.controller.is_connected:
            await self.controller.set_color(0, 0, 0, force=True)
        await self.controller.disconnect()
        self._last_sent_rgb = None
        self._notify_change()

    async def set_enabled(self, enabled: bool):
        self.enabled = bool(enabled)
        if not self.enabled:
            if self.controller.is_connected:
                await self.controller.set_color(0, 0, 0, force=True)
        else:
            self._last_sent_rgb = None
            if self.address and not self.controller.is_connected and not self.connecting:
                self.trigger_connect(self.address, self.name, self.protocol)
        self._notify_change()

    def set_color_order(self, order: str):
        norm = (order or "RGB").strip().upper()
        if norm in VALID_COLOR_ORDERS:
            self.color_order = norm
            self.controller.color_order = norm
            self._last_sent_rgb = None
            self._notify_change()

    def compute_target_rgb(self, st: dict, now_mono: Optional[float] = None) -> tuple[int, int, int]:
        now = time.monotonic() if now_mono is None else now_mono
        if not self.enabled:
            self._smooth_energy = 0.0
            self._smooth_rgb = [0.0, 0.0, 0.0]
            return (0, 0, 0)

        is_playing = bool(st.get("is_playing", False))
        paused_fs = bool(st.get("paused_for_fullscreen", False))
        raw_energy = float(st.get("energy") or 0.0)
        beat_strength = float(st.get("beat_strength") or 0.0)

        if paused_fs or not is_playing:
            if self._paused_since is None:
                self._paused_since = now
            # Fade gently dark once playback pauses or fullscreen app takes focus
            idle_active = (now - self._paused_since) < 1.2
            if not idle_active:
                for idx in range(3):
                    self._smooth_rgb[idx] *= 0.65
                self._smooth_energy *= 0.65
                return (
                    0 if self._smooth_rgb[0] < 1.5 else int(self._smooth_rgb[0]),
                    0 if self._smooth_rgb[1] < 1.5 else int(self._smooth_rgb[1]),
                    0 if self._smooth_rgb[2] < 1.5 else int(self._smooth_rgb[2]),
                )
        else:
            self._paused_since = None

        alpha_e = 0.58 if raw_energy > self._smooth_energy else 0.20
        self._smooth_energy = self._smooth_energy * (1.0 - alpha_e) + raw_energy * alpha_e

        tr, tg, tb = compute_edge_strip_rgb(
            edge_mode=st.get("edge", "album"),
            song_time=float(st.get("song_time") or 0.0),
            palette_rgb=st.get("palette_rgb") or [255, 255, 255],
            energy=self._smooth_energy,
            beat_strength=beat_strength,
            is_active_playback=is_playing and not paused_fs,
            paused_for_fullscreen=paused_fs,
        )

        # Asymmetric RGB slew: crisp upward punch on drops, smooth release
        for idx, target_c in enumerate((tr, tg, tb)):
            cur = self._smooth_rgb[idx]
            slew = 0.65 if target_c > cur else 0.30
            self._smooth_rgb[idx] = cur + (target_c - cur) * slew

        return (
            max(0, min(255, int(round(self._smooth_rgb[0])))),
            max(0, min(255, int(round(self._smooth_rgb[1])))),
            max(0, min(255, int(round(self._smooth_rgb[2])))),
        )

    async def _sync_loop(self):
        while self._running:
            try:
                now = time.monotonic()
                if (
                    HAS_BLE
                    and self.enabled
                    and self.auto_connect
                    and self.address
                    and not self.controller.is_connected
                    and not self.connecting
                    and now >= self._next_reconnect_at
                ):
                    self._next_reconnect_at = now + 8.0
                    self.trigger_connect(self.address, self.name, self.protocol)

                if self.controller.is_connected:
                    st = self._state_provider()
                    rgb = self.compute_target_rgb(st, now_mono=now)
                    if rgb != self._last_sent_rgb:
                        if await self.controller.set_color(rgb[0], rgb[1], rgb[2]):
                            self._last_sent_rgb = rgb
            except asyncio.CancelledError:
                break
            except Exception:
                pass
            await asyncio.sleep(0.034)
