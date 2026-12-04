import asyncio
import unittest
from unittest.mock import Mock, patch
import server

class ShutdownTests(unittest.IsolatedAsyncioTestCase):
    async def test_shutdown_request_sets_event_and_arms_watchdog(self):
        state = Mock()
        state._loop = asyncio.get_running_loop()
        state._stop_event = asyncio.Event()
        with patch.object(server.threading, 'Timer') as timer:
            server._request_shutdown(state)
            await asyncio.sleep(0)
        self.assertTrue(state._stop_event.is_set())
        timer.assert_called_once()
        timer.return_value.start.assert_called_once()

    async def test_missing_lifecycle_is_safe(self):
        state = Mock()
        state._stop_event = None
        with patch.object(server.threading, 'Timer') as timer:
            server._request_shutdown(state)
        timer.assert_not_called()

if __name__ == '__main__':
    unittest.main()
