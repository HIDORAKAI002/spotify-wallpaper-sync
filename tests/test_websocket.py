import unittest
from unittest.mock import patch
from aiohttp.test_utils import AioHTTPTestCase
import server

class WebSocketTests(AioHTTPTestCase):
    async def get_application(self):
        with patch.object(server.WallpaperSyncServer, "_load_settings"):
            self.state = server.WallpaperSyncServer()
        self.state._save_settings = lambda: None
        self.original_state = server.app_state
        server.app_state = self.state
        app = server.web.Application()
        app.router.add_get('/ws', server.ws_handler)
        app.router.add_route('*', '/api/media_bridge', server.api_media_bridge)
        return app

    async def asyncTearDown(self):
        await super().asyncTearDown()
        server.app_state = self.original_state

    async def test_chat_and_visual_options(self):
        async with self.client.ws_connect('/ws') as ws:
            await ws.receive_json()
            await ws.receive_json()
            await ws.send_json({'action': 'set_display_mode', 'display_mode': 'chat'})
            self.assertEqual((await ws.receive_json())['data']['display_mode'], 'chat')
            await ws.send_json({'action': 'set_visual_options', 'options': {'edge': 'rgb', 'camera': True, 'gta_transition': True, 'art': 'bad'}})
            options = (await ws.receive_json())['data']['visual_options']
            self.assertEqual(options['edge'], 'rgb')
            self.assertTrue(options['camera'])
            self.assertTrue(options['gta_transition'])
            self.assertNotEqual(options['art'], 'bad')

    async def test_media_bridge_endpoint_updates_tracker_state(self):
        opt = await self.client.options('/api/media_bridge')
        self.assertEqual(opt.status, 204)
        self.assertEqual(opt.headers.get('Access-Control-Allow-Origin'), '*')
        resp = await self.client.post('/api/media_bridge', json={
            'title': 'Paaro',
            'artist': 'Aditya Rikhari',
            'is_playing': True,
            'position_sec': 42.5,
            'duration_sec': 195.0,
        })
        self.assertEqual(resp.status, 200)
        self.assertEqual(self.state.media._bridge_state['title'], 'Paaro')

    async def test_missing_session_playback(self):
        async with self.client.ws_connect('/ws') as ws:
            await ws.receive_json()
            await ws.receive_json()
            await ws.send_json({'action': 'media_control', 'command': 'play'})
            result = await ws.receive_json()
            self.assertEqual(result['type'], 'media_control_result')
            self.assertFalse(result['result']['ok'])

if __name__ == '__main__':
    unittest.main()
