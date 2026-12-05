import sys
import unittest
from unittest.mock import patch

import media_fallback as mf


class MediaFallbackTitleTests(unittest.TestCase):
    def test_parses_spotify_dash_format_only_for_spotify_exe(self):
        parsed = mf.parse_media_window_title("spotify.exe", "Aditya Rikhari - Paaro")
        self.assertEqual(parsed, {"title": "Paaro", "artist": "Aditya Rikhari", "source_app": "Spotify"})
        self.assertIsNone(mf.parse_media_window_title("notepad.exe", "Aditya Rikhari - Paaro"))

    def test_rejects_idle_spotify_window_titles(self):
        self.assertIsNone(mf.parse_media_window_title("spotify.exe", "Spotify Free"))
        self.assertIsNone(mf.parse_media_window_title("spotify.exe", "Spotify Premium"))
        self.assertIsNone(mf.parse_media_window_title("chrome.exe", "Spotify - Web Player - Google Chrome"))

    def test_parses_spotify_web_bullets_and_rejects_anime_and_youtube_titles(self):
        chrome = mf.parse_media_window_title("chrome.exe", "Paaro \u2022 Aditya Rikhari - Google Chrome")
        self.assertEqual(chrome, {"title": "Paaro", "artist": "Aditya Rikhari", "source_app": "Chrome (Spotify Web)"})

        edge = mf.parse_media_window_title("msedge.exe", "her \u00b7 JVKE - Microsoft Edge")
        self.assertEqual(edge, {"title": "her", "artist": "JVKE", "source_app": "Edge (Spotify Web)"})

        self.assertIsNone(mf.parse_media_window_title("chrome.exe", "Aniwave - A Returner's Magic Should Be Special Episode 5 - Google Chrome"))
        self.assertIsNone(mf.parse_media_window_title("chrome.exe", "Watch Solo Leveling \u2022 HiAnime - Google Chrome"))
        self.assertIsNone(mf.parse_media_window_title("msedge.exe", "Aditya Rikhari - Paaro - YouTube - Microsoft Edge"))
        self.assertIsNone(mf.parse_media_window_title("chrome.exe", "Lo-fi Beats Mix - YouTube - Google Chrome"))
        self.assertIsNone(mf.parse_media_window_title("chrome.exe", "Track - Apple Music - Google Chrome"))

    def test_coreaudio_spotify_gate_checks_target_executable(self):
        with patch.object(mf.os, "name", "nt"), \
             patch.object(mf, "read_coreaudio_active_exes", return_value={"chrome.exe": (True, 0.42), "spotify.exe": (False, 0.0)}):
            self.assertFalse(mf.is_spotify_audio_active("spotify.exe"))
            self.assertTrue(mf.is_spotify_audio_active("chrome.exe"))

    def test_ignores_editor_and_non_media_titles(self):
        self.assertIsNone(mf.parse_media_window_title("Code.exe", "Paaro \u2022 Aditya Rikhari"))
        self.assertIsNone(mf.parse_media_window_title("chrome.exe", "GitHub - Issues - Google Chrome"))
        self.assertIsNone(mf.parse_media_window_title("chrome.exe", "New Tab - Google Chrome"))

    def test_itunes_match_prefers_exact_artist_and_avoids_karaoke(self):
        picked = mf._pick_best_itunes_result(
            [
                {"trackName": "Paaro (Karaoke Version)", "artistName": "Aditya Rikhari Tribute"},
                {"trackName": "Paaro", "artistName": "Aditya Rikhari"},
            ],
            "Paaro",
            "Aditya Rikhari",
        )
        self.assertEqual(picked["artistName"], "Aditya Rikhari")
        unrelated = mf._pick_best_itunes_result(
            [{"trackName": "Paaro", "artistName": "Someone Else"}],
            "Paaro",
            "Aditya Rikhari",
        )
        self.assertIsNone(unrelated)

    def test_lyrics_clean_query_strips_slowed_and_reverb(self):
        import lyrics_engine
        self.assertEqual(lyrics_engine._clean_query("KU LO SA - slowed and reverb"), "KU LO SA")
        self.assertEqual(lyrics_engine._clean_query("Blinding Lights (Sped Up)"), "Blinding Lights")


class MediaKeyFallbackTests(unittest.TestCase):
    def test_rejects_unknown_commands(self):
        with patch.object(mf.os, "name", "nt"):
            res = mf.send_media_key_fallback("explode")
        self.assertFalse(res["ok"])

    @unittest.skipUnless(sys.platform == "win32", "Windows Virtual-Key dispatch test")
    def test_sends_play_pause_vk_event(self):
        calls = []
        with patch.object(mf._user32, "keybd_event", side_effect=lambda *a: calls.append(a)):
            res = mf.send_media_key_fallback("toggle")
        self.assertTrue(res["ok"])
        self.assertEqual(len(calls), 2)
        self.assertEqual(calls[0][0], mf._VK_MEDIA_PLAY_PAUSE)
        self.assertEqual(calls[1][2], mf._KEYEVENTF_KEYUP)


if __name__ == "__main__":
    unittest.main()
