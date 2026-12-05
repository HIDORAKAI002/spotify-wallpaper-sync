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

    def test_inspect_thumbnail_bytes_distinguishes_complete_vs_truncated(self):
        import io
        from PIL import Image
        buf = io.BytesIO()
        Image.new('RGB', (600, 600), (220, 180, 40)).save(buf, format='JPEG')
        full_jpg = buf.getvalue()
        self.assertEqual(spotify_media._inspect_thumbnail_bytes(full_jpg), (True, 600, 600))
        self.assertEqual(spotify_media._inspect_thumbnail_bytes(full_jpg[:-40]), (False, 0, 0))

    async def test_chunked_winrt_stream_reads_complete_thumbnail_and_upgrades_small_art(self):
        import io
        from PIL import Image
        small_buf = io.BytesIO()
        Image.new('RGB', (120, 120), (40, 140, 220)).save(small_buf, format='JPEG')
        small_bytes = small_buf.getvalue()
        hd_buf = io.BytesIO()
        Image.new('RGB', (1200, 1200), (255, 205, 50)).save(hd_buf, format='JPEG')
        hd_bytes = hd_buf.getvalue()

        # Simulate WinRT DataReader returning bytes in two separate chunks
        class FakeReader:
            def __init__(self, offset):
                self._offset = offset
                self._chunk = b""
            async def load_async(self, count):
                half = max(1, min(count, len(small_bytes) // 2 + 1))
                self._chunk = small_bytes[self._offset:self._offset + half]
                return len(self._chunk)
            def read_bytes(self, out_buf):
                out_buf[:] = self._chunk
            def close(self): pass

        class FakeStream:
            size = len(small_bytes)
            def get_input_stream_at(self, offset): return offset
            def close(self): pass

        class FakeThumb:
            async def open_read_async(self): return FakeStream()

        self.tracker.title = "Let Go"
        self.tracker.artist = "Ark Patrol"
        props = SimpleNamespace(thumbnail=FakeThumb())
        with patch.object(spotify_media, "DataReader", FakeReader), \
             patch.object(spotify_media, "_fetch_cleaned_itunes_metadata", AsyncMock(return_value={"artwork_bytes": hd_bytes, "album": "Single", "duration_sec": 200})):
            res_pal_raw = await self.tracker._read_thumbnail_palette(props)
            self.assertIsNotNone(res_pal_raw)
            self.assertEqual(res_pal_raw[1], small_bytes)
            await self.tracker._update_palette_bg(self.tracker.track_id, props)
            self.assertEqual(self.tracker.thumbnail_bytes, hd_bytes)

    async def test_spotify_only_filter_blocks_anime_ide_and_youtube(self):
        class DetailedSession:
            def __init__(self, app, title, artist='', album='', playing=True):
                self.source_app_user_model_id = app
                self.title = title
                self.artist = artist
                self.album = album
                self.playing = playing
            def get_playback_info(self):
                return SimpleNamespace(playback_status=1 if self.playing else 0, controls=None)
            async def try_get_media_properties_async(self):
                return SimpleNamespace(title=self.title, artist=self.artist, album_title=self.album, thumbnail=None)
            def get_timeline_properties(self):
                return SimpleNamespace(end_time=datetime.timedelta(seconds=180), position=datetime.timedelta(seconds=12), last_updated_time=None)

        anime = DetailedSession('Chrome', "Aniwave - A Returner's Magic Should Be Special Season 2", artist='', album='', playing=True)
        ide = DetailedSession('Google.AntigravityIDE', 'project-showreel-30s.mp4', artist='', album='', playing=True)
        yt = DetailedSession('Chrome', 'Cool AMV', artist='AnimeChannel', album='', playing=True)
        spotify_web = DetailedSession('Chrome', 'her', artist='JVKE', album='her', playing=True)
        spotify_app = DetailedSession('Spotify.exe', 'Blinding Lights', artist='The Weeknd', album='After Hours', playing=True)

        with patch.object(spotify_media, 'list_browser_window_titles', return_value=[]):
            # Only anime + IDE + non-album YouTube running -> all rejected
            self.tracker._manager = Manager([anime, ide, yt], ide)
            with patch.object(self.tracker, '_poll_fallback_sources', AsyncMock(return_value=None)):
                snap = await self.tracker.poll()
            self.assertEqual(snap['title'], '')

            # Spotify Web (Chrome with artist + album) alongside anime & IDE -> picks Spotify Web
            self.tracker._manager = Manager([anime, ide, spotify_web], ide)
            with patch.object(self.tracker, '_update_palette_bg', new_callable=AsyncMock):
                snap = await self.tracker.poll()
            self.assertEqual(snap['title'], 'her')
            self.assertEqual(snap['artist'], 'JVKE')

            # Spotify Desktop + anime -> Spotify Desktop wins cleanly
            self.tracker._manager = Manager([anime, spotify_app], anime)
            with patch.object(self.tracker, '_update_palette_bg', new_callable=AsyncMock):
                snap = await self.tracker.poll()
            self.assertEqual(snap['title'], 'Blinding Lights')

    def test_audio_analyzer_gate_mutes_non_spotify_audio(self):
        import audio_analyzer
        az = audio_analyzer.AudioToneAnalyzer()
        az.bass, az.mids, az.highs, az.energy, az.beat, az.beat_strength = 0.8, 0.6, 0.4, 0.7, True, 0.9
        az.set_audio_gate(False)
        for _ in range(20):
            az.decay_muted_step()
        snap = az.snapshot()
        self.assertFalse(snap['beat'])
        self.assertEqual(snap['bass'], 0.0)
        self.assertEqual(snap['energy'], 0.0)

if __name__ == '__main__': unittest.main()
