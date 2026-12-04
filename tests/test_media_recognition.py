import asyncio
import datetime
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
import spotify_media

class Session:
    def __init__(self, app='Spotify', title='Song', playing=True, broken=False):
        self.source_app_user_model_id = app
        self.title = title
        self.playing = playing
        self.broken = broken
    def get_playback_info(self):
        if self.broken:
            raise RuntimeError('session was closed')
        return SimpleNamespace(playback_status=1 if self.playing else 0, controls=None)
    async def try_get_media_properties_async(self):
        return SimpleNamespace(title=self.title, artist='Artist', album_title='Album', thumbnail=None)
    def get_timeline_properties(self):
        return SimpleNamespace(end_time=datetime.timedelta(seconds=120), position=datetime.timedelta(seconds=3), last_updated_time=None)

class Manager:
    def __init__(self, sessions, current=None):
        self.sessions = sessions
        self.current = current
    def get_sessions(self): return self.sessions
    def get_current_session(self): return self.current

class RecognitionTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.flags = patch.multiple(spotify_media, HAS_GSMTC=True, PlaybackStatus=SimpleNamespace(PLAYING=1))
        self.flags.start()
        self.addCleanup(self.flags.stop)
        self.tracker = spotify_media.SpotifyMediaTracker()

    async def asyncTearDown(self):
        await self.tracker.shutdown()

    async def test_hung_manager_is_cancelled_and_retried(self):
        manager = Manager([Session()])
        class Operation:
            status = 0
            cancelled = False
            def cancel(self):
                self.cancelled = True
                self.status = 2
            def get_results(self): return manager
        operations = []
        def request():
            operation = Operation()
            operations.append(operation)
            return operation
        with patch.object(spotify_media, 'MediaManager', SimpleNamespace(request_async=request)), \
             patch.object(spotify_media, 'MANAGER_TIMEOUT_SEC', 0.01):
            await self.tracker.poll()
            self.tracker._manager_request_started -= 1
            result = await self.tracker.poll()
            self.assertIn('timed out', result['error'])
            self.assertTrue(operations[0].cancelled)
            await self.tracker.poll()
            self.assertEqual(len(operations), 1)
            self.tracker._manager_retry_at = 0
            await self.tracker.poll()
            self.assertEqual(len(operations), 2)
            operations[1].status = 1
            self.assertEqual((await self.tracker.poll())['title'], 'Song')

    async def test_broken_session_does_not_hide_playing_track(self):
        valid = Session(title='Playing')
        self.tracker._manager = Manager([Session(broken=True), valid], valid)
        self.assertEqual((await self.tracker.poll())['title'], 'Playing')

    async def test_paused_session_is_selected_without_current(self):
        session = Session(app='browser', playing=False)
        self.tracker._manager = Manager([session])
        self.assertEqual((await self.tracker.poll())['title'], 'Song')

    async def test_transient_empty_sessions_and_metadata(self):
        session = Session()
        manager = Manager([session], session)
        self.tracker._manager = manager
        self.assertEqual((await self.tracker.poll())['title'], 'Song')
        manager.sessions, manager.current = [], None
        self.assertEqual((await self.tracker.poll())['title'], 'Song')
        self.tracker._empty_since -= 3
        self.assertEqual((await self.tracker.poll())['title'], '')
        manager.sessions, manager.current = [session], session
        self.assertEqual((await self.tracker.poll())['title'], 'Song')
        session.title = ''
        self.assertEqual((await self.tracker.poll())['title'], 'Song')
        self.tracker._last_metadata_at -= 3
        self.assertEqual((await self.tracker.poll())['title'], '')

    async def test_hung_properties_timeout_falls_back_without_hanging(self):
        class HungOp:
            status = 0
            cancelled = False
            def cancel(self):
                self.cancelled = True
                self.status = 2
            def get_results(self):
                return None

        op = HungOp()
        session = Session()
        session.try_get_media_properties_async = lambda: op
        self.tracker._manager = Manager([session], session)
        self.tracker.update_bridge_state({
            'title': 'Paaro',
            'artist': 'Aditya Rikhari',
            'is_playing': True,
            'position_sec': 12.5,
            'duration_sec': 180.0,
        })
        with patch.object(spotify_media, '_await_winrt_op', side_effect=asyncio.TimeoutError), \
             patch.object(self.tracker, '_load_fallback_metadata', new_callable=AsyncMock):
            snap = await self.tracker.poll()
            await self.tracker.shutdown()
        self.assertEqual(snap['title'], 'Paaro')
        self.assertEqual(snap['source_mode'], 'bridge')
        self.assertEqual(snap['sync_accuracy'], 'exact')
        self.assertIsNone(self.tracker._manager)
        self.assertIsNone(self.tracker._manager_request)

    async def test_phantom_track_clears_when_fallback_disappears(self):
        self.tracker.update_bridge_state({
            'title': 'Paaro',
            'artist': 'Aditya Rikhari',
            'is_playing': True,
            'position_sec': 5.0,
        })
        with patch.object(spotify_media, 'HAS_GSMTC', False), \
             patch.object(spotify_media, 'probe_fallback_media', return_value=None), \
             patch.object(self.tracker, '_load_fallback_metadata', new_callable=AsyncMock):
            snap = await self.tracker.poll()
            await self.tracker.shutdown()
            self.assertEqual(snap['title'], 'Paaro')
            self.tracker._bridge_updated_at -= 10.0
            snap = await self.tracker.poll()
            self.assertEqual(snap['title'], 'Paaro')
            self.tracker._empty_since -= 3.0
            snap = await self.tracker.poll()
            self.assertEqual(snap['title'], '')
            self.assertEqual(snap['source_mode'], 'idle')

    def test_extract_palette_handles_truncated_jpeg_bytes(self):
        import io
        from PIL import Image
        buf = io.BytesIO()
        Image.new('RGB', (64, 64), (210, 80, 45)).save(buf, format='JPEG')
        truncated = buf.getvalue()[:-18]
        pal = spotify_media._extract_palette_from_bytes(truncated)
        self.assertNotEqual(pal['rgb'], [255, 255, 255])
        self.assertNotEqual(pal['accent'], '#ffffff')

if __name__ == '__main__': unittest.main()
