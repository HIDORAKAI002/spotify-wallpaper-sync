import ctypes
import sys
import unittest
from unittest.mock import patch

if sys.platform == "win32":
    import wallpaper_host as host
else:
    host = None


@unittest.skipUnless(host, "Windows host APIs are required")
class WallpaperHostSafetyTests(unittest.TestCase):
    def test_verified_wallpaper_hwnd_requires_exact_title_and_browser_class(self):
        def fake_class(hwnd, buf, _n):
            buf.value = "Chrome_WidgetWin_1" if hwnd in (101, 102, 103) else "Progman"
            return len(buf.value)

        def fake_title(hwnd, buf, _n):
            titles = {
                101: "SWS::WallpaperLayer",
                102: "SWS::WallpaperLayer - Google Chrome",
                103: "Antigravity",
                104: "SWS::WallpaperLayer",
            }
            buf.value = titles.get(hwnd, "")
            return len(buf.value)

        with patch.object(host.user32, "IsWindow", return_value=True), \
             patch.object(host.user32, "GetClassNameW", side_effect=fake_class), \
             patch.object(host.user32, "GetWindowTextW", side_effect=fake_title), \
             patch.object(host.user32, "GetWindowThreadProcessId", return_value=1), \
             patch.object(host, "_is_browser_exe_pid", return_value=True):
            self.assertTrue(host._is_verified_wallpaper_hwnd(101))
            self.assertFalse(host._is_verified_wallpaper_hwnd(102))
            self.assertFalse(host._is_verified_wallpaper_hwnd(103))
            self.assertFalse(host._is_verified_wallpaper_hwnd(104))

    def test_terminate_pid_refuses_personal_browser_pid_outside_allowed_set(self):
        with patch.object(host, "_is_browser_exe_pid", return_value=True), \
             patch.object(host.kernel32, "OpenProcess") as open_proc:
            host._terminate_pid_if_browser(99999, allowed_pids={11111, 22222})
        open_proc.assert_not_called()

    def test_command_matches_profile_dir_only_matches_exact_wallpaper_profile(self):
        target = r"C:\Users\josep\AppData\Local\SpotifyWallpaperSync\.wallpaper_profile"
        self.assertTrue(
            host._command_matches_profile_dir(
                f'"C:\\Edge\\msedge.exe" --app=http://127.0.0.1:8787?wallpaper=1 --user-data-dir={target} --no-first-run',
                target,
            )
        )
        self.assertTrue(
            host._command_matches_profile_dir(
                f'"C:\\Edge\\msedge.exe" --user-data-dir="{target}"',
                target,
            )
        )
        self.assertFalse(
            host._command_matches_profile_dir(
                r'"C:\Google\Chrome\Application\chrome.exe" --user-data-dir="C:\Users\josep\AppData\Local\Google\Chrome\User Data"',
                target,
            )
        )
        self.assertFalse(
            host._command_matches_profile_dir(
                f'"C:\\Edge\\msedge.exe" --user-data-dir={target}_other',
                target,
            )
        )

    def test_desktop_mouse_bridge_dpi_scaled_primary_hitboxes(self):
        bridge = host.DesktopMouseBridge()
        layout = {
            "x": 0,
            "y": 0,
            "width": 3840,
            "height": 1080,
            "monitors": [
                {"x": 1920, "y": 0, "width": 1920, "height": 1080, "primary": True},
                {"x": 0, "y": 0, "width": 1920, "height": 1080, "primary": False},
            ],
        }
        bridge._monitor_layout = layout
        bridge._monitor_layout_at = 1e12

        def fake_cursor(pt_ptr):
            pt = ctypes.cast(pt_ptr, ctypes.POINTER(host.wt.POINT)).contents
            pt.x = 3810
            pt.y = 540
            return True

        def fake_cls(_hwnd, buf, _n):
            buf.value = "WorkerW"
            return len(buf.value)

        with patch.object(host.user32, "IsWindow", return_value=True), \
             patch.object(host.user32, "GetAsyncKeyState", return_value=0x8000), \
             patch.object(host.user32, "GetCursorPos", side_effect=fake_cursor), \
             patch.object(host.user32, "WindowFromPoint", return_value=500), \
             patch.object(host.user32, "GetAncestor", return_value=500), \
             patch.object(host.user32, "GetClassNameW", side_effect=fake_cls), \
             patch.object(host.user32, "GetDpiForWindow", return_value=144):
            mouse = bridge.poll(12345)

        self.assertTrue(mouse["on_desktop"])
        self.assertTrue(mouse["down"])
        self.assertTrue(mouse["near_arrow"])
        self.assertFalse(mouse["near_island"])


if __name__ == "__main__":
    unittest.main()
