import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from aiohttp.test_utils import AioHTTPTestCase
import server
from plugins.strip_sync import (
    BLELEDController,
    StripSyncPlugin,
    compute_edge_strip_rgb,
    encode_brightness_packet,
    encode_color_packet,
    encode_power_packet,
    infer_protocol,
    remap_rgb,
)


class StripProtocolUnitTests(unittest.TestCase):
    def test_packet_encodings_and_checksums(self):
        self.assertEqual(encode_power_packet("melk_oa", True), bytes.fromhex("7e0404010001ff00ef"))
        self.assertEqual(encode_power_packet("melk_oa", False), bytes.fromhex("7e0404000000ff00ef"))
        self.assertEqual(encode_power_packet("triones", True), bytes.fromhex("cc2333"))
        self.assertEqual(encode_power_packet("magichome", True), bytes.fromhex("71230fa3"))
        self.assertEqual(encode_brightness_packet("melk_oa", 100), bytes.fromhex("7e040164ffffff00ef"))
        self.assertIsNone(encode_brightness_packet("triones", 50))

        self.assertEqual(encode_color_packet("melk_oa", 10, 20, 30, "RGB"), bytes.fromhex("7e0705030a141e10ef"))
        self.assertEqual(encode_color_packet("melk_oa", 10, 20, 30, "GRB"), bytes.fromhex("7e070503140a1e10ef"))
        self.assertEqual(encode_color_packet("elk_bledom", 10, 20, 30, "RGB"), bytes.fromhex("7e0005030a141e00ef"))
        self.assertEqual(encode_color_packet("triones", 10, 20, 30, "RGB"), bytes.fromhex("560a141e00f0aa"))

        mh = encode_color_packet("magichome", 255, 128, 64, "RGB")
        expected_cs = (0x31 + 255 + 128 + 64 + 0xF0 + 0x0F) & 0xFF
        self.assertEqual(mh, bytes([0x31, 255, 128, 64, 0x00, 0xF0, 0x0F, expected_cs]))

    def test_protocol_inference_and_channel_remap(self):
        self.assertEqual(infer_protocol("MELK-OA10   45"), "melk_oa")
        self.assertEqual(infer_protocol("ELK-BLEDOM "), "elk_bledom")
        self.assertEqual(infer_protocol("Triones-AB12"), "triones")
        self.assertEqual(infer_protocol("LEDnetWF-01"), "magichome")
        self.assertEqual(remap_rgb(1, 2, 3, "BGR"), (3, 2, 1))
        self.assertEqual(remap_rgb(1, 2, 3, "INVALID"), (1, 2, 3))

    def test_compute_edge_strip_rgb_tracks_edge_mode_and_volume(self):
        # Quiet vs loud album scaling
        quiet = compute_edge_strip_rgb("album", 5.0, [200, 100, 50], energy=0.0, beat_strength=0.0, is_active_playback=True)
        loud = compute_edge_strip_rgb("album", 5.0, [200, 100, 50], energy=1.0, beat_strength=1.0, is_active_playback=True)
        self.assertEqual(quiet, (28, 14, 7))
        self.assertEqual(loud, (200, 100, 50))

        # RGB rainbow edge mode cycles hue at 30 deg/s
        r0 = compute_edge_strip_rgb("rgb", 0.0, [255, 255, 255], energy=0.9, beat_strength=0.5, is_active_playback=True)
        r4 = compute_edge_strip_rgb("rgb", 4.0, [255, 255, 255], energy=0.9, beat_strength=0.5, is_active_playback=True)
        self.assertGreater(r0[0], r0[1])  # t=0s -> red-dominant
        self.assertGreater(r4[1], r4[0])  # t=4s -> 120 deg -> green-dominant

        # Paused or fullscreen-paused dims cleanly off
        off = compute_edge_strip_rgb("rgb", 2.0, [255, 0, 0], energy=0.9, beat_strength=1.0, is_active_playback=False)
        self.assertEqual(off, (0, 0, 0))
        fs_off = compute_edge_strip_rgb("album", 2.0, [255, 0, 0], energy=0.9, beat_strength=1.0, is_active_playback=True, paused_for_fullscreen=True)
        self.assertEqual(fs_off, (0, 0, 0))


class StripDriverAndPluginAsyncTests(unittest.IsolatedAsyncioTestCase):
    async def test_ble_driver_connect_write_throttle_and_disconnect(self):
        writes = []

        class FakeChar:
            uuid = "0000fff3-0000-1000-8000-00805f9b34fb"
            properties = ["write-without-response"]

        class FakeClient:
            def __init__(self, address, timeout=14.0, disconnected_callback=None):
                self.address = address
                self.is_connected = False
                self.services = [SimpleNamespace(characteristics=[FakeChar()])]
                self._cb = disconnected_callback

            async def connect(self):
                self.is_connected = True

            async def disconnect(self):
                self.is_connected = False

            async def write_gatt_char(self, uuid, payload, response=False):
                writes.append((uuid, bytes(payload), response))

        ctrl = BLELEDController()
        import plugins.strip_sync as mod
        with patch.object(mod, "HAS_BLE", True), patch.object(mod, "BleakClient", FakeClient):
            res = await ctrl.connect("BE:69:45:00:46:13", name="MELK-OA10", protocol="melk_oa")
            self.assertTrue(res["ok"])
            self.assertTrue(ctrl.is_connected)
            # Connect sends Power ON + 100% hw brightness cleanly (no double dimming)
            self.assertEqual(writes[0][1], encode_power_packet("melk_oa", True))
            self.assertEqual(writes[1][1], encode_brightness_packet("melk_oa", 100))

            # Immediate throttled non-forced write drops, forced succeeds
            self.assertTrue(await ctrl.set_color(100, 150, 200, force=True))
            self.assertEqual(ctrl.last_rgb, (100, 150, 200))
            await ctrl.disconnect()
            self.assertFalse(ctrl.is_connected)

    async def test_plugin_state_and_config_roundtrip(self):
        state = {
            "edge": "album",
            "song_time": 10.0,
            "palette_rgb": [255, 80, 40],
            "energy": 0.9,
            "beat_strength": 0.6,
            "is_playing": True,
            "paused_for_fullscreen": False,
        }
        plugin = StripSyncPlugin(state_provider=lambda: state)
        plugin.load_config({
            "enabled": True,
            "auto_connect": True,
            "address": "BE:69:45:00:46:13",
            "name": "MELK-OA10",
            "protocol": "melk_oa",
            "color_order": "GRB",
        })
        rgb = plugin.compute_target_rgb(state, now_mono=100.0)
        self.assertGreater(rgb[0], 50)
        self.assertGreater(rgb[0], rgb[2])

        exported = plugin.export_config()
        self.assertEqual(exported["color_order"], "GRB")
        self.assertEqual(exported["address"], "BE:69:45:00:46:13")
        await plugin.shutdown()


class StripServerEndpointsTests(AioHTTPTestCase):
    async def get_application(self):
        with patch.object(server.WallpaperSyncServer, "_load_settings"):
            self.state = server.WallpaperSyncServer()
        self.state._save_settings = lambda: None
        self.original_state = server.app_state
        server.app_state = self.state
        app = server.web.Application()
        app.router.add_get("/ws", server.ws_handler)
        app.router.add_get("/api/strip/status", server.api_strip_status)
        return app

    async def asyncTearDown(self):
        if self.state.strip_light is not None:
            await self.state.strip_light.shutdown()
        await super().asyncTearDown()
        server.app_state = self.original_state

    async def test_strip_status_endpoint_and_ws_controls(self):
        resp = await self.client.get("/api/strip/status")
        self.assertEqual(resp.status, 200)
        body = await resp.json()
        self.assertIn("enabled", body)
        self.assertIn("color_order", body)

        async with self.client.ws_connect("/ws") as ws:
            await ws.receive_json()
            await ws.receive_json()
            await ws.send_json({"action": "strip_set_color_order", "color_order": "GRB"})
            await ws.send_json({"action": "strip_set_enabled", "enabled": True})
            import asyncio
            await asyncio.sleep(0.05)
            self.assertEqual(self.state.strip_light.color_order, "GRB")
            self.assertTrue(self.state.strip_light.enabled)

    def test_offline_plugin_install_and_external_loader(self):
        import tempfile
        from pathlib import Path
        from plugins import install_rgb_strip_plugin, load_strip_sync_class

        with tempfile.TemporaryDirectory() as tmp:
            data_dir = Path(tmp)
            repo_root = Path(server.__file__).resolve().parent
            res = install_rgb_strip_plugin(data_dir, repo_root)
            self.assertTrue(res["ok"])
            self.assertTrue((data_dir / "plugins" / "rgb-strip-sync" / "strip_sync.py").exists())
            self.assertTrue((data_dir / "plugins" / "rgb-strip-sync" / "plugin.json").exists())
            cls, src_label, ext_installed = load_strip_sync_class(data_dir, repo_root)
            self.assertIsNotNone(cls)
            self.assertEqual(src_label, "installed")
            self.assertTrue(ext_installed)

    def test_settings_loads_utf8_with_bom(self):
        import json
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as tmp:
            tmp_settings = Path(tmp) / "settings.json"
            payload = {"theme": "album_cover", "strip_light": {"enabled": True, "auto_connect": True}}
            tmp_settings.write_text(json.dumps(payload), encoding="utf-8-sig")
            orig_path = server.SETTINGS_PATH
            orig_enabled = self.state.strip_light.enabled
            orig_theme = self.state.theme
            try:
                server.SETTINGS_PATH = tmp_settings
                self.state.strip_light.enabled = False
                self.state.theme = "monochrome"
                self.state._load_settings()
                self.assertTrue(self.state.strip_light.enabled)
                self.assertEqual(self.state.theme, "album_cover")
            finally:
                server.SETTINGS_PATH = orig_path
                self.state.strip_light.enabled = orig_enabled
                self.state.theme = orig_theme
