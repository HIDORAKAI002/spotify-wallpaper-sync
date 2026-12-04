import asyncio
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

import server


class TelemetryResponsivenessTests(unittest.IsolatedAsyncioTestCase):
    async def test_slow_media_poll_does_not_block_client_updates(self):
        with patch.object(server.WallpaperSyncServer, "_load_settings"):
            state = server.WallpaperSyncServer()
        state.host.is_attached  # Use the host's ordinary detached state.
        state.ws_clients.add(object())
        state.broadcast = AsyncMock()
        waiting = asyncio.Event()

        async def slow_poll():
            await waiting.wait()
            return {"track_id": ""}

        state.media.poll = slow_poll
        task = asyncio.create_task(state.media_and_telemetry_loop())
        try:
            await asyncio.sleep(0.2)
            ticks = [call for call in state.broadcast.call_args_list if call.args[0]["type"] == "tick"]
            self.assertGreaterEqual(len(ticks), 3)
        finally:
            task.cancel()
            await task


class StartupSafetyTests(unittest.TestCase):
    def test_unrecognized_service_is_not_shut_down(self):
        fake_socket = MagicMock()
        fake_socket.__enter__.return_value.connect_ex.return_value = 0
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'{"other": true}'
        with patch.object(server.socket, "socket", return_value=fake_socket), \
             patch.object(server.urllib.request, "urlopen", return_value=response) as open_url:
            self.assertFalse(server._stop_existing_instance())
        self.assertEqual(open_url.call_count, 1)

    def test_local_urlopen_bypasses_env_proxy_by_default(self):
        with patch.object(server._NO_PROXY_OPENER, "open", return_value="ok") as open_direct:
            self.assertEqual(server._local_urlopen("http://127.0.0.1:8787/api/state"), "ok")
        open_direct.assert_called_once()


if __name__ == "__main__":
    unittest.main()
