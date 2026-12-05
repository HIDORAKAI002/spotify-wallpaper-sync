import unittest
from unittest.mock import patch

import updater
import server
from aiohttp.test_utils import AioHTTPTestCase


class UpdaterUnitTests(unittest.TestCase):
    def test_normalize_version_strips_leading_v(self):
        self.assertEqual(updater.normalize_version("v1.0.2"), "1.0.2")
        self.assertEqual(updater.normalize_version("1.0.1"), "1.0.1")
        self.assertTrue(updater.is_newer_version("1.1.0", "1.0.1"))
        self.assertFalse(updater.is_newer_version("1.0.0", "1.1.0"))
        self.assertFalse(updater.is_newer_version("1.1.0", "1.1.0"))

    def test_extract_exe_asset_prefers_matching_binary(self):
        payload = {
            "assets": [
                {"name": "notes.txt", "browser_download_url": "https://github.com/a/b/notes.txt"},
                {"name": "SpotifyWallpaperSync.exe", "browser_download_url": "https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/download/v1.0.2/SpotifyWallpaperSync.exe"},
            ]
        }
        self.assertIn("v1.0.2/SpotifyWallpaperSync.exe", updater._extract_exe_asset(payload))


class UpdaterEndpointTests(AioHTTPTestCase):
    async def get_application(self):
        with patch.object(server.WallpaperSyncServer, "_load_settings"):
            self.state = server.WallpaperSyncServer()
        self.state._save_settings = lambda: None
        self.original_state = server.app_state
        server.app_state = self.state
        app = server.web.Application()
        app.router.add_post("/api/update/check", server.api_update_check)
        app.router.add_post("/api/update/apply", server.api_update_apply)
        return app

    async def asyncTearDown(self):
        await super().asyncTearDown()
        server.app_state = self.original_state

    async def test_update_check_detects_mismatched_latest_release(self):
        fake = {
            "current_version": "1.0.1",
            "latest_version": "1.0.2",
            "update_available": True,
            "release_url": "https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/tag/v1.0.2",
            "download_url": "https://github.com/HIDORAKAI002/spotify-wallpaper-sync/releases/download/v1.0.2/SpotifyWallpaperSync.exe",
            "checked_at": 100.0,
            "error": None,
        }
        with patch.object(server, "check_latest_release", return_value=fake):
            resp = await self.client.post("/api/update/check")
            self.assertEqual(resp.status, 200)
            body = await resp.json()
        self.assertTrue(body["update_available"])
        self.assertEqual(body["latest_version"], "1.0.2")
        self.assertTrue(self.state._active_payload()["update"]["update_available"])

    async def test_update_apply_triggers_self_update(self):
        with patch.object(server, "launch_self_update", return_value={"ok": True, "mode": "update_script"}) as launch:
            resp = await self.client.post("/api/update/apply")
            self.assertEqual(resp.status, 200)
            body = await resp.json()
        self.assertTrue(body["ok"])
        launch.assert_called_once()


if __name__ == "__main__":
    unittest.main()
