import ctypes
import sys
import unittest
from unittest.mock import patch

if sys.platform == "win32":
    import wallpaper_host as host
else:
    host = None


@unittest.skipUnless(host, "Windows monitor APIs are required")
class MonitorLayoutTests(unittest.TestCase):
    def test_negative_origin_and_primary_order(self):
        metrics = {76: -1920, 77: -200, 78: 4480, 79: 1640}
        rectangles = {
            1: (-1920, 0, 0, 1080, 0),
            2: (0, -200, 2560, 1240, 1),
        }

        def enumerate_monitors(_dc, _clip, callback, _data):
            for handle in (1, 2):
                callback(handle, None, None, 0)
            return True

        def monitor_info(handle, pointer):
            info = ctypes.cast(pointer, ctypes.POINTER(host.MONITORINFO)).contents
            left, top, right, bottom, flags = rectangles[handle]
            info.rcMonitor = host.wt.RECT(left, top, right, bottom)
            info.dwFlags = flags
            return True

        with patch.object(host.user32, 'GetSystemMetrics', side_effect=metrics.get), \
             patch.object(host.user32, 'EnumDisplayMonitors', side_effect=enumerate_monitors), \
             patch.object(host.user32, 'GetMonitorInfoW', side_effect=monitor_info):
            layout = host.get_monitor_layout()

        self.assertEqual((layout['x'], layout['y'], layout['width'], layout['height']), (-1920, -200, 4480, 1640))
        self.assertEqual(layout['monitors'], [
            {'x': 1920, 'y': 0, 'width': 2560, 'height': 1440, 'primary': True},
            {'x': 0, 'y': 200, 'width': 1920, 'height': 1080, 'primary': False},
        ])

    def test_failed_enumeration_uses_primary_screen(self):
        metrics = {76: 0, 77: 0, 78: 0, 79: 0, 0: 1920, 1: 1080}
        with patch.object(host.user32, 'GetSystemMetrics', side_effect=metrics.get), \
             patch.object(host.user32, 'EnumDisplayMonitors', return_value=False):
            layout = host.get_monitor_layout()
        self.assertEqual(layout['monitors'], [{'x': 0, 'y': 0, 'width': 1920, 'height': 1080, 'primary': True}])


if __name__ == '__main__':
    unittest.main()
