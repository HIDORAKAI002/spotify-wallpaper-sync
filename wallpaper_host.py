import ctypes
import ctypes.wintypes as wt
import os
import subprocess
import sys
import time
import winreg
from pathlib import Path
from typing import Optional

user32 = ctypes.windll.user32
try:
    dwmapi = ctypes.windll.dwmapi
except Exception:
    dwmapi = None

# Explicit 64-bit safe Win32 signatures (prevents HWND truncation on x64 Windows!)
user32.FindWindowW.argtypes = [wt.LPCWSTR, wt.LPCWSTR]
user32.FindWindowW.restype = wt.HWND

user32.FindWindowExW.argtypes = [wt.HWND, wt.HWND, wt.LPCWSTR, wt.LPCWSTR]
user32.FindWindowExW.restype = wt.HWND

user32.SendMessageTimeoutW.argtypes = [
    wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM, wt.UINT, wt.UINT, ctypes.POINTER(ctypes.c_ulonglong)
]
user32.SendMessageTimeoutW.restype = wt.LPARAM

user32.SetParent.argtypes = [wt.HWND, wt.HWND]
user32.SetParent.restype = wt.HWND

user32.GetWindowLongW.argtypes = [wt.HWND, ctypes.c_int]
user32.GetWindowLongW.restype = ctypes.c_long

user32.SetWindowLongW.argtypes = [wt.HWND, ctypes.c_int, ctypes.c_long]
user32.SetWindowLongW.restype = ctypes.c_long

user32.SetWindowPos.argtypes = [wt.HWND, wt.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wt.UINT]
user32.SetWindowPos.restype = wt.BOOL

user32.ShowWindow.argtypes = [wt.HWND, ctypes.c_int]
user32.ShowWindow.restype = wt.BOOL

user32.SetForegroundWindow.argtypes = [wt.HWND]
user32.SetForegroundWindow.restype = wt.BOOL

user32.keybd_event.argtypes = [ctypes.c_ubyte, ctypes.c_ubyte, wt.DWORD, ctypes.c_void_p]
user32.keybd_event.restype = None

user32.GetCursorPos.argtypes = [ctypes.POINTER(wt.POINT)]
user32.GetCursorPos.restype = wt.BOOL

user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
user32.GetAsyncKeyState.restype = ctypes.c_short

user32.IsWindow.argtypes = [wt.HWND]
user32.IsWindow.restype = wt.BOOL

user32.WindowFromPoint.argtypes = [wt.POINT]
user32.WindowFromPoint.restype = wt.HWND

user32.GetAncestor.argtypes = [wt.HWND, wt.UINT]
user32.GetAncestor.restype = wt.HWND

user32.GetWindowThreadProcessId.argtypes = [wt.HWND, ctypes.POINTER(wt.DWORD)]
user32.GetWindowThreadProcessId.restype = wt.DWORD

user32.RedrawWindow.argtypes = [wt.HWND, ctypes.POINTER(wt.RECT), wt.HRGN, wt.UINT]
user32.RedrawWindow.restype = wt.BOOL

kernel32 = ctypes.windll.kernel32
kernel32.OpenProcess.argtypes = [wt.DWORD, wt.BOOL, wt.DWORD]
kernel32.OpenProcess.restype = wt.HANDLE
kernel32.TerminateProcess.argtypes = [wt.HANDLE, wt.UINT]
kernel32.TerminateProcess.restype = wt.BOOL
kernel32.CloseHandle.argtypes = [wt.HANDLE]
kernel32.CloseHandle.restype = wt.BOOL

TH32CS_SNAPPROCESS = 0x00000002
INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value


class PROCESSENTRY32W(ctypes.Structure):
    _fields_ = [
        ("dwSize", wt.DWORD),
        ("cntUsage", wt.DWORD),
        ("th32ProcessID", wt.DWORD),
        ("th32DefaultHeapID", ctypes.POINTER(ctypes.c_ulong)),
        ("th32ModuleID", wt.DWORD),
        ("cntThreads", wt.DWORD),
        ("th32ParentProcessID", wt.DWORD),
        ("pcPriClassBase", ctypes.c_long),
        ("dwFlags", wt.DWORD),
        ("szExeFile", wt.WCHAR * 260),
    ]


kernel32.CreateToolhelp32Snapshot.argtypes = [wt.DWORD, wt.DWORD]
kernel32.CreateToolhelp32Snapshot.restype = wt.HANDLE
kernel32.Process32FirstW.argtypes = [wt.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
kernel32.Process32FirstW.restype = wt.BOOL
kernel32.Process32NextW.argtypes = [wt.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
kernel32.Process32NextW.restype = wt.BOOL

COMPETING_WALLPAPER_EXES = {
    "wallpaper32.exe",
    "wallpaper64.exe",
    "ui32.exe",
    "lively.exe",
    "lively.ui.exe",
    "lively.playerwebview2.exe",
    "lively.playercefsharp.exe",
    "sucrose.exe",
    "desktophut.exe",
}
STARTUP_REG_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"
STARTUP_REG_NAME = "SpotifyWallpaperSync"

GA_ROOT = 2
PROCESS_TERMINATE = 0x0001
RDW_INVALIDATE = 0x0001
RDW_ERASE = 0x0004
RDW_FRAME = 0x0400
RDW_ALLCHILDREN = 0x0080
RDW_UPDATENOW = 0x0100
SW_HIDE = 0
VK_LBUTTON = 0x01
VK_F11 = 0x7A
KEYEVENTF_KEYUP = 0x0002

user32.PostMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
user32.PostMessageW.restype = wt.BOOL

user32.GetWindowTextW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]
user32.GetWindowTextW.restype = ctypes.c_int

user32.IsWindowVisible.argtypes = [wt.HWND]
user32.IsWindowVisible.restype = wt.BOOL

user32.GetSystemMetrics.argtypes = [ctypes.c_int]
user32.GetSystemMetrics.restype = ctypes.c_int

user32.GetForegroundWindow.argtypes = []
user32.GetForegroundWindow.restype = wt.HWND

user32.GetWindowRect.argtypes = [wt.HWND, ctypes.POINTER(wt.RECT)]
user32.GetWindowRect.restype = wt.BOOL

user32.GetClassNameW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]
user32.GetClassNameW.restype = ctypes.c_int

user32.IsIconic.argtypes = [wt.HWND]
user32.IsIconic.restype = wt.BOOL

user32.MonitorFromWindow.argtypes = [wt.HWND, wt.DWORD]
user32.MonitorFromWindow.restype = wt.HMONITOR


class MONITORINFO(ctypes.Structure):
    _fields_ = [
        ("cbSize", wt.DWORD),
        ("rcMonitor", wt.RECT),
        ("rcWork", wt.RECT),
        ("dwFlags", wt.DWORD),
    ]


user32.GetMonitorInfoW.argtypes = [wt.HMONITOR, ctypes.POINTER(MONITORINFO)]
user32.GetMonitorInfoW.restype = wt.BOOL

user32.EnumWindows.argtypes = [ctypes.c_void_p, wt.LPARAM]
user32.EnumWindows.restype = wt.BOOL

user32.SetProcessDpiAwarenessContext.argtypes = [wt.HANDLE]
user32.SetProcessDpiAwarenessContext.restype = wt.BOOL

user32.SetProcessDPIAware.argtypes = []
user32.SetProcessDPIAware.restype = wt.BOOL

user32.SystemParametersInfoW.argtypes = [wt.UINT, wt.UINT, wt.LPVOID, wt.UINT]
user32.SystemParametersInfoW.restype = wt.BOOL

if dwmapi is not None:
    dwmapi.DwmGetWindowAttribute.argtypes = [wt.HWND, wt.DWORD, ctypes.c_void_p, wt.DWORD]
    dwmapi.DwmGetWindowAttribute.restype = ctypes.c_long

MONITOR_DEFAULTTONEAREST = 2
DWMWA_CLOAKED = 14
_IGNORED_SHELL_CLASSES = {
    "Progman",
    "WorkerW",
    "Shell_TrayWnd",
    "Shell_SecondaryTrayWnd",
    "Windows.UI.Core.CoreWindow",
    "XamlExplorerHostWindow",
    "TopLevelWindowForOverflowXamlIsland",
    "LockScreenController",
}

GWL_STYLE = -16
GWL_EXSTYLE = -20
WS_CAPTION = 0x00C00000
WS_THICKFRAME = 0x00040000
WS_MINIMIZE = 0x20000000
WS_MAXIMIZE = 0x01000000
WS_MAXIMIZEBOX = 0x00010000
WS_SYSMENU = 0x00080000
WS_POPUP = 0x80000000
WS_CHILD = 0x40000000
WS_VISIBLE = 0x10000000
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_APPWINDOW = 0x00040000
WS_EX_NOACTIVATE = 0x08000000
SWP_FRAMECHANGED = 0x0020
SWP_SHOWWINDOW = 0x0040
SWP_NOACTIVATE = 0x0010
SW_SHOW = 5
SW_RESTORE = 9
WM_CLOSE = 0x0010

if getattr(sys, "frozen", False):
    DATA_DIR = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "SpotifyWallpaperSync"
    DATA_DIR.mkdir(parents=True, exist_ok=True)
else:
    DATA_DIR = Path(__file__).resolve().parent
LOG_PATH = DATA_DIR / "wallpaper_debug.log"


def _log(msg: str):
    try:
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            f.write(f"[{time.strftime('%H:%M:%S')}] {msg}\n")
    except Exception:
        pass


def _enable_dpi_awareness():
    try:
        # Per-Monitor DPI Aware V2 (-4)
        user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        try:
            user32.SetProcessDPIAware()
        except Exception:
            pass


_enable_dpi_awareness()


def _find_desktop_layer() -> tuple[int, int]:
    """
    Universal Windows 10 + Windows 11 (23H2 / 24H2+) desktop wallpaper layer resolver.
    Returns (parent_hwnd, insert_after_hwnd).
    """
    progman = user32.FindWindowW("Progman", "Program Manager")
    if not progman:
        progman = user32.FindWindowW("Progman", None)
    if not progman:
        return 0, 0

    res = ctypes.c_ulonglong(0)
    # 0x052C spawns the WorkerW layer behind SHELLDLL_DefView
    user32.SendMessageTimeoutW(progman, 0x052C, 0xD, 0x1, 0x0, 1000, ctypes.byref(res))
    user32.SendMessageTimeoutW(progman, 0x052C, 0x0, 0x0, 0x0, 1000, ctypes.byref(res))
    time.sleep(0.15)

    # Windows 11 24H2+ layout: SHELLDLL_DefView & WorkerW live directly inside Progman
    shell_in_prog = user32.FindWindowExW(progman, 0, "SHELLDLL_DefView", None)
    workerw_in_prog = user32.FindWindowExW(progman, 0, "WorkerW", None)
    if shell_in_prog and workerw_in_prog:
        _log(f"Win11 24H2+ layout detected: progman={hex(progman)} shell={hex(shell_in_prog)} child_workerw={hex(workerw_in_prog)}")
        return workerw_in_prog, 0
    if shell_in_prog:
        _log(f"Progman+Shell layout: progman={hex(progman)} shell={hex(shell_in_prog)}")
        return progman, shell_in_prog

    # Classic Windows 10 / Win11 23H2 layout: top-level WorkerW sibling behind SHELLDLL_DefView
    workerw = [0]

    @ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
    def enum_cb(top_hwnd, _lparam):
        shell = user32.FindWindowExW(top_hwnd, 0, "SHELLDLL_DefView", None)
        if shell:
            w = user32.FindWindowExW(0, top_hwnd, "WorkerW", None)
            if w:
                workerw[0] = w
        return True

    user32.EnumWindows(enum_cb, 0)
    if workerw[0]:
        _log(f"Classic WorkerW layout detected: workerw={hex(workerw[0])}")
        return workerw[0], 0

    _log(f"Fallback to Progman: {hex(progman)}")
    return progman, 0


def _find_window_by_title(substr: str) -> int:
    found = [0]
    buf = ctypes.create_unicode_buffer(512)

    @ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
    def enum_cb(hwnd, _lparam):
        if user32.IsWindowVisible(hwnd):
            user32.GetWindowTextW(hwnd, buf, 512)
            if substr.lower() in buf.value.lower():
                found[0] = hwnd
                return False
        return True

    user32.EnumWindows(enum_cb, 0)
    return found[0]


def _find_browser_exe() -> Optional[str]:
    candidates = [
        os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
        os.path.expandvars(r"%LocalAppData%\Google\Chrome\Application\chrome.exe"),
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    return None


def is_fullscreen_app_active(own_hwnd: int = 0, own_pids: Optional[set[int]] = None) -> bool:
    """Returns True if another foreground application is covering the full monitor."""
    try:
        fg = user32.GetForegroundWindow()
        if not fg or fg == own_hwnd:
            return False
        if own_hwnd and user32.GetAncestor(fg, GA_ROOT) == own_hwnd:
            return False
        if own_pids:
            fg_pid = wt.DWORD(0)
            user32.GetWindowThreadProcessId(fg, ctypes.byref(fg_pid))
            if fg_pid.value in own_pids or fg_pid.value == os.getpid():
                return False
        if not user32.IsWindowVisible(fg) or user32.IsIconic(fg):
            return False

        if dwmapi is not None:
            cloaked = wt.DWORD(0)
            if dwmapi.DwmGetWindowAttribute(fg, DWMWA_CLOAKED, ctypes.byref(cloaked), ctypes.sizeof(cloaked)) == 0:
                if cloaked.value != 0:
                    return False

        cls_buf = ctypes.create_unicode_buffer(128)
        user32.GetClassNameW(fg, cls_buf, 128)
        if cls_buf.value in _IGNORED_SHELL_CLASSES:
            return False

        title_buf = ctypes.create_unicode_buffer(256)
        user32.GetWindowTextW(fg, title_buf, 256)
        if "spotify wallpaper sync" in title_buf.value.lower():
            return False

        rect = wt.RECT()
        if not user32.GetWindowRect(fg, ctypes.byref(rect)):
            return False

        # Normal maximized windows have WS_CAPTION; only true borderless/F11/fullscreen apps lack it
        style = user32.GetWindowLongW(fg, GWL_STYLE)
        if (style & WS_CAPTION) == WS_CAPTION:
            return False

        hmon = user32.MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST)
        if not hmon:
            return False
        mi = MONITORINFO()
        mi.cbSize = ctypes.sizeof(MONITORINFO)
        if not user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
            return False

        mon = mi.rcMonitor
        return (
            rect.left <= mon.left
            and rect.top <= mon.top
            and rect.right >= mon.right
            and rect.bottom >= mon.bottom
        )
    except Exception:
        return False


class DesktopMouseBridge:
    """Forwards desktop clicks/hover to the WorkerW-parented wallpaper UI."""

    def __init__(self):
        self._was_down = False
        self._last_click_ts = 0.0

    def poll(self, attached_hwnd: int) -> dict:
        if not attached_hwnd:
            self._was_down = False
            return {"on_desktop": False, "clicked": False, "x": 0, "y": 0, "near_arrow": False}
        try:
            state = user32.GetAsyncKeyState(VK_LBUTTON)
            is_down = bool(state & 0x8000)
            was_pressed = bool(state & 0x0001)
            raw_click = (is_down and not self._was_down) or (was_pressed and not self._was_down)
            self._was_down = is_down

            now = time.monotonic()
            clicked_edge = False
            if raw_click and (now - self._last_click_ts) > 0.18:
                clicked_edge = True
                self._last_click_ts = now

            pt = wt.POINT()
            if not user32.GetCursorPos(ctypes.byref(pt)):
                return {"on_desktop": False, "clicked": False, "x": 0, "y": 0, "near_arrow": False}

            under = user32.WindowFromPoint(pt)
            root = user32.GetAncestor(under, GA_ROOT) if under else 0
            cls_under = ctypes.create_unicode_buffer(128)
            cls_root = ctypes.create_unicode_buffer(128)
            if under:
                user32.GetClassNameW(under, cls_under, 128)
            if root:
                user32.GetClassNameW(root, cls_root, 128)

            desktop_classes = {"Progman", "WorkerW", "SHELLDLL_DefView", "SysListView32"}
            on_desktop = (
                under == attached_hwnd
                or root == attached_hwnd
                or cls_under.value in desktop_classes
                or cls_root.value in desktop_classes
            )
            if not on_desktop:
                return {"on_desktop": False, "clicked": False, "x": 0, "y": 0, "near_arrow": False}

            hmon = user32.MonitorFromWindow(attached_hwnd, MONITOR_DEFAULTTONEAREST)
            mi = MONITORINFO()
            mi.cbSize = ctypes.sizeof(MONITORINFO)
            if hmon and user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
                mon = mi.rcMonitor
                rx = pt.x - mon.left
                ry = pt.y - mon.top
                mw = mon.right - mon.left
                mh = mon.bottom - mon.top
            else:
                rx, ry = pt.x, pt.y
                mw = user32.GetSystemMetrics(0)
                mh = user32.GetSystemMetrics(1)

            in_mon = (0 <= rx <= mw) and (0 <= ry <= mh)
            near_arrow = in_mon and (mw - 84 <= rx <= mw) and (abs(ry - mh * 0.5) <= 72)

            return {
                "on_desktop": True,
                "clicked": clicked_edge and in_mon,
                "x": rx,
                "y": ry,
                "near_arrow": near_arrow,
            }
        except Exception:
            return {"on_desktop": False, "clicked": False, "x": 0, "y": 0, "near_arrow": False}


def set_run_on_startup(enabled: bool) -> bool:
    """Adds or removes SpotifyWallpaperSync from HKCU Run registry key."""
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, STARTUP_REG_PATH, 0, winreg.KEY_SET_VALUE) as key:
            if enabled:
                if getattr(sys, "frozen", False):
                    cmd = f'"{Path(sys.executable).resolve()}" --wallpaper'
                else:
                    pyw = Path(sys.executable).with_name("pythonw.exe")
                    exe = pyw if pyw.exists() else Path(sys.executable)
                    script = Path(__file__).resolve().with_name("server.py")
                    cmd = f'"{exe}" "{script}" --wallpaper'
                winreg.SetValueEx(key, STARTUP_REG_NAME, 0, winreg.REG_SZ, cmd)
            else:
                try:
                    winreg.DeleteValue(key, STARTUP_REG_NAME)
                except FileNotFoundError:
                    pass
        return True
    except Exception:
        return False


def is_run_on_startup_enabled() -> bool:
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, STARTUP_REG_PATH, 0, winreg.KEY_READ) as key:
            val, _ = winreg.QueryValueEx(key, STARTUP_REG_NAME)
            return bool(val)
    except Exception:
        return False


def kill_competing_wallpapers() -> int:
    """Terminates competing live-wallpaper processes when Exclusive Mode is enabled."""
    killed = 0
    snap = kernel32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
    if snap == INVALID_HANDLE_VALUE or not snap:
        return 0
    try:
        entry = PROCESSENTRY32W()
        entry.dwSize = ctypes.sizeof(PROCESSENTRY32W)
        if not kernel32.Process32FirstW(snap, ctypes.byref(entry)):
            return 0
        own_pid = os.getpid()
        while True:
            name = (entry.szExeFile or "").lower()
            if name in COMPETING_WALLPAPER_EXES and entry.th32ProcessID != own_pid:
                hproc = kernel32.OpenProcess(PROCESS_TERMINATE, False, entry.th32ProcessID)
                if hproc:
                    if kernel32.TerminateProcess(hproc, 0):
                        killed += 1
                    kernel32.CloseHandle(hproc)
            if not kernel32.Process32NextW(snap, ctypes.byref(entry)):
                break
    except Exception:
        pass
    finally:
        kernel32.CloseHandle(snap)
    return killed


class WindowsWallpaperHost:
    def __init__(self):
        self.attached_hwnd: int = 0
        self.is_attached: bool = False
        self._proc: Optional[subprocess.Popen] = None
        self.own_pids: set[int] = {os.getpid()}

    def launch_window(self, url: str, wallpaper_mode: bool = False) -> dict:
        exe = _find_browser_exe()
        if not exe:
            return {"ok": False, "error": "Microsoft Edge or Google Chrome not found."}

        profile_dir = str(DATA_DIR / ".browser_profile")
        args = [
            exe,
            f"--app={url}",
            f"--user-data-dir={profile_dir}",
            "--disable-features=msEdgeSidebarV2",
            "--no-first-run",
            "--no-default-browser-check",
            "--window-position=0,0",
        ]
        if wallpaper_mode:
            _enable_dpi_awareness()
            w = user32.GetSystemMetrics(0)
            h = user32.GetSystemMetrics(1)
            args.append(f"--window-size={w},{h}")
            args.append("--start-fullscreen")
        else:
            args.append("--window-size=1280,760")

        self._proc = subprocess.Popen(args)
        if self._proc and self._proc.pid:
            self.own_pids.add(self._proc.pid)
        if wallpaper_mode:
            return self.attach_existing("Spotify Wallpaper Sync", wait_sec=8.0)
        return {"ok": True, "attached": False}

    def attach_existing(self, title_substr: str = "Spotify Wallpaper Sync", wait_sec: float = 6.0) -> dict:
        _enable_dpi_awareness()
        hwnd = 0
        deadline = time.monotonic() + wait_sec
        while time.monotonic() < deadline:
            hwnd = _find_window_by_title(title_substr)
            if hwnd:
                break
            time.sleep(0.25)

        if not hwnd:
            _log("ERROR: Could not find Spotify Wallpaper Sync window.")
            return {"ok": False, "error": "Could not locate the Spotify Wallpaper Sync window to attach."}

        parent_hwnd, insert_after = _find_desktop_layer()
        if not parent_hwnd:
            _log("ERROR: Could not find desktop Progman/WorkerW layer.")
            return {"ok": False, "error": "Could not locate Windows desktop wallpaper layer."}

        hmon = user32.MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST)
        mi = MONITORINFO()
        mi.cbSize = ctypes.sizeof(MONITORINFO)
        if hmon and user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
            mon = mi.rcMonitor
            mon_x, mon_y = mon.left, mon.top
            w, h = mon.right - mon.left, mon.bottom - mon.top
        else:
            mon_x, mon_y = 0, 0
            w = user32.GetSystemMetrics(0)
            h = user32.GetSystemMetrics(1)

        parent_rect = wt.RECT()
        if user32.GetWindowRect(parent_hwnd, ctypes.byref(parent_rect)):
            rel_x = mon_x - parent_rect.left
            rel_y = mon_y - parent_rect.top
        else:
            rel_x, rel_y = mon_x, mon_y

        _log(f"Attaching hwnd={hex(hwnd)} to parent={hex(parent_hwnd)} pos=({rel_x},{rel_y}) size={w}x{h}")

        # Restore if minimized/maximized so Chromium unlocks its client size
        user32.ShowWindow(hwnd, SW_RESTORE)

        # If window still has a Chromium titlebar (preview mode -> attach), trigger F11 fullscreen first
        win_rect = wt.RECT()
        if user32.GetWindowRect(hwnd, ctypes.byref(win_rect)):
            cur_w = win_rect.right - win_rect.left
            cur_h = win_rect.bottom - win_rect.top
            if cur_w < w or cur_h < h:
                try:
                    if user32.SetForegroundWindow(hwnd):
                        time.sleep(0.06)
                        user32.keybd_event(VK_F11, 0, 0, None)
                        user32.keybd_event(VK_F11, 0, KEYEVENTF_KEYUP, None)
                        time.sleep(0.32)
                except Exception:
                    pass

        # Strip borders/titlebar/maximize flags and hide from taskbar/Alt-Tab
        style = user32.GetWindowLongW(hwnd, GWL_STYLE)
        style = (style & ~(WS_CAPTION | WS_THICKFRAME | WS_MINIMIZE | WS_MAXIMIZE | WS_MAXIMIZEBOX | WS_SYSMENU | WS_POPUP)) | WS_CHILD | WS_VISIBLE
        user32.SetWindowLongW(hwnd, GWL_STYLE, style)

        ex_style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        ex_style = (ex_style | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) & ~WS_EX_APPWINDOW
        user32.SetWindowLongW(hwnd, GWL_EXSTYLE, ex_style)

        # Resize to full monitor BEFORE and AFTER SetParent so Chromium's Aura host updates to 100%
        flags = SWP_FRAMECHANGED | SWP_SHOWWINDOW | SWP_NOACTIVATE
        user32.SetWindowPos(hwnd, 0, mon_x, mon_y, w, h, flags)
        user32.SetParent(hwnd, parent_hwnd)
        user32.SetWindowPos(hwnd, insert_after, rel_x, rel_y, w, h, flags)
        user32.ShowWindow(hwnd, SW_SHOW)
        time.sleep(0.10)
        user32.SetWindowPos(hwnd, insert_after, rel_x, rel_y, w, h, flags)

        self.attached_hwnd = hwnd
        self.is_attached = True
        pid = wt.DWORD(0)
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value:
            self.own_pids.add(pid.value)
        _log("Attached successfully!")
        return {"ok": True, "attached": True, "width": w, "height": h}

    def detach(self) -> dict:
        hwnd = self.attached_hwnd or _find_window_by_title("Spotify Wallpaper Sync")
        if hwnd and user32.IsWindow(hwnd):
            try:
                user32.ShowWindow(hwnd, SW_HIDE)
                user32.SetParent(hwnd, 0)
                style = user32.GetWindowLongW(hwnd, GWL_STYLE)
                style = (style & ~WS_CHILD) | WS_POPUP | WS_SYSMENU
                user32.SetWindowLongW(hwnd, GWL_STYLE, style)
                user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)

                deadline = time.monotonic() + 0.5
                while time.monotonic() < deadline and user32.IsWindow(hwnd):
                    time.sleep(0.05)

                if user32.IsWindow(hwnd):
                    pid = wt.DWORD(0)
                    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
                    if pid.value:
                        hproc = kernel32.OpenProcess(PROCESS_TERMINATE, False, pid.value)
                        if hproc:
                            kernel32.TerminateProcess(hproc, 0)
                            kernel32.CloseHandle(hproc)
            except Exception:
                pass

        if self._proc is not None and self._proc.poll() is None:
            try:
                self._proc.terminate()
            except Exception:
                pass
        self._proc = None
        self.attached_hwnd = 0
        self.is_attached = False

        # Repaint Progman / WorkerW and restore native Windows wallpaper
        try:
            rdw_flags = RDW_INVALIDATE | RDW_ERASE | RDW_FRAME | RDW_ALLCHILDREN | RDW_UPDATENOW
            progman = user32.FindWindowW("Progman", "Program Manager") or user32.FindWindowW("Progman", None)
            if progman:
                user32.RedrawWindow(progman, None, 0, rdw_flags)
                child_w = user32.FindWindowExW(progman, 0, "WorkerW", None)
                if child_w:
                    user32.RedrawWindow(child_w, None, 0, rdw_flags)
            user32.SystemParametersInfoW(0x0014, 0, None, 0x02)
        except Exception:
            pass
        return {"ok": True, "attached": False}
