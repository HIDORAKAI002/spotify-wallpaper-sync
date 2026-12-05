import ctypes
import ctypes.wintypes as wt
import os
import re
import subprocess
import sys
import threading
import time
import winreg
from pathlib import Path
from typing import Optional

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32
try:
    dwmapi = ctypes.windll.dwmapi
except Exception:
    dwmapi = None

gdi32.CreateRectRgn.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int]
gdi32.CreateRectRgn.restype = wt.HRGN
gdi32.DeleteObject.argtypes = [wt.HGDIOBJ]
gdi32.DeleteObject.restype = wt.BOOL

user32.SetWindowRgn.argtypes = [wt.HWND, wt.HRGN, wt.BOOL]
user32.SetWindowRgn.restype = ctypes.c_int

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

user32.GetParent.argtypes = [wt.HWND]
user32.GetParent.restype = wt.HWND

try:
    user32.GetDpiForWindow.argtypes = [wt.HWND]
    user32.GetDpiForWindow.restype = wt.UINT
except Exception:
    pass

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
kernel32.QueryFullProcessImageNameW.argtypes = [wt.HANDLE, wt.DWORD, wt.LPWSTR, ctypes.POINTER(wt.DWORD)]
kernel32.QueryFullProcessImageNameW.restype = wt.BOOL

try:
    ntdll = ctypes.windll.ntdll
    ntdll.NtQueryInformationProcess.argtypes = [
        wt.HANDLE,
        ctypes.c_int,
        ctypes.c_void_p,
        wt.ULONG,
        ctypes.POINTER(wt.ULONG),
    ]
    ntdll.NtQueryInformationProcess.restype = ctypes.c_long
except Exception:
    ntdll = None

class _UNICODE_STRING(ctypes.Structure):
    _fields_ = [("Length", wt.USHORT), ("MaximumLength", wt.USHORT), ("Buffer", wt.LPWSTR)]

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

WALLPAPER_WINDOW_TITLE = "SWS::WallpaperLayer"
PREVIEW_WINDOW_TITLE = "Spotify Wallpaper Sync — Preview"
_ALLOWED_BROWSER_EXES = {"msedge.exe", "chrome.exe"}

COMPETING_WALLPAPER_EXES = {
    "wallpaper32.exe",
    "wallpaper64.exe",
    "lively.exe",
    "lively.ui.exe",
    "lively.playerwebview2.exe",
    "lively.playercefsharp.exe",
    "sucrose.exe",
    "desktophut.exe",
}
STARTUP_REG_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"
STARTUP_REG_NAME = "SpotifyWallpaperSync"

GA_PARENT = 1
GA_ROOT = 2
PROCESS_TERMINATE = 0x0001
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
RDW_INVALIDATE = 0x0001
RDW_ERASE = 0x0004
RDW_FRAME = 0x0400
RDW_ALLCHILDREN = 0x0080
RDW_UPDATENOW = 0x0100
SW_HIDE = 0
VK_LBUTTON = 0x01

user32.PostMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
user32.PostMessageW.restype = wt.BOOL

user32.GetWindowTextW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]
user32.GetWindowTextW.restype = ctypes.c_int

user32.IsWindowVisible.argtypes = [wt.HWND]
user32.IsWindowVisible.restype = wt.BOOL

user32.GetWindow.argtypes = [wt.HWND, wt.UINT]
user32.GetWindow.restype = wt.HWND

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

MONITORENUMPROC = ctypes.WINFUNCTYPE(wt.BOOL, wt.HMONITOR, wt.HDC, ctypes.POINTER(wt.RECT), wt.LPARAM)
user32.EnumDisplayMonitors.argtypes = [wt.HDC, ctypes.POINTER(wt.RECT), MONITORENUMPROC, wt.LPARAM]
user32.EnumDisplayMonitors.restype = wt.BOOL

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
WS_BORDER = 0x00800000
WS_THICKFRAME = 0x00040000
WS_MINIMIZE = 0x20000000
WS_MAXIMIZE = 0x01000000
WS_MAXIMIZEBOX = 0x00010000
WS_SYSMENU = 0x00080000
WS_POPUP = 0x80000000
WS_CHILD = 0x40000000
WS_CLIPSIBLINGS = 0x04000000
WS_CLIPCHILDREN = 0x02000000
WS_VISIBLE = 0x10000000
WS_EX_TOPMOST = 0x00000008
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_WINDOWEDGE = 0x00000100
WS_EX_APPWINDOW = 0x00040000
WS_EX_DLGMODALFRAME = 0x00000001
WS_EX_NOACTIVATE = 0x08000000
SWP_NOZORDER = 0x0004
SWP_NOACTIVATE = 0x0010
SWP_FRAMECHANGED = 0x0020
SWP_SHOWWINDOW = 0x0040
SWP_HIDEWINDOW = 0x0080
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


def _get_process_image_path(pid: int) -> str:
    if not pid:
        return ""
    hproc = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not hproc:
        return ""
    try:
        buf = ctypes.create_unicode_buffer(512)
        sz = wt.DWORD(512)
        if kernel32.QueryFullProcessImageNameW(hproc, 0, buf, ctypes.byref(sz)):
            return buf.value
    except Exception:
        pass
    finally:
        kernel32.CloseHandle(hproc)
    return ""


def _is_browser_exe_pid(pid: int) -> bool:
    path = _get_process_image_path(pid)
    return bool(path and os.path.basename(path).lower() in _ALLOWED_BROWSER_EXES)


def _terminate_pid_if_browser(pid: int, allowed_pids: Optional[set[int]] = None):
    if not _is_browser_exe_pid(pid):
        return
    # Never terminate a user's personal browser instance unless its PID belongs to our spawned hosts
    if allowed_pids is not None and pid not in allowed_pids:
        return
    hproc = kernel32.OpenProcess(PROCESS_TERMINATE, False, pid)
    if hproc:
        try:
            kernel32.TerminateProcess(hproc, 0)
        finally:
            kernel32.CloseHandle(hproc)


def _get_process_command_line(pid: int) -> str:
    if not pid or ntdll is None:
        return ""
    hproc = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not hproc:
        return ""
    try:
        ret_len = wt.ULONG(0)
        ntdll.NtQueryInformationProcess(hproc, 60, None, 0, ctypes.byref(ret_len))
        if not ret_len.value or ret_len.value > 65536:
            return ""
        buf = ctypes.create_string_buffer(ret_len.value)
        status = ntdll.NtQueryInformationProcess(hproc, 60, buf, ret_len.value, ctypes.byref(ret_len))
        if status != 0:
            return ""
        us = _UNICODE_STRING.from_buffer(buf)
        return us.Buffer or ""
    except Exception:
        return ""
    finally:
        kernel32.CloseHandle(hproc)


def _command_matches_profile_dir(cmd: str, profile_dir: str) -> bool:
    if not cmd or not profile_dir:
        return False
    expected = os.path.normcase(os.path.normpath(str(profile_dir).strip().rstrip("\\/")))
    if not expected:
        return False
    for match in re.finditer(r'--user-data-dir=(?:"([^"]+)"|([^\s]+))', cmd, flags=re.I):
        raw_path = (match.group(1) or match.group(2) or "").strip()
        if not raw_path:
            continue
        actual = os.path.normcase(os.path.normpath(raw_path.rstrip("\\/")))
        if actual == expected:
            return True
    return False


def _cleanup_orphaned_profile_browsers(profile_dir: Path, exclude_pids: Optional[set[int]] = None) -> int:
    """Terminates ONLY orphaned browser processes locked onto our isolated .wallpaper_profile directory."""
    if os.name != "nt":
        return 0
    snap = kernel32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
    if snap == INVALID_HANDLE_VALUE or not snap:
        return 0
    killed = 0
    profile_str = str(profile_dir)
    skip = exclude_pids or set()
    try:
        entry = PROCESSENTRY32W()
        entry.dwSize = ctypes.sizeof(PROCESSENTRY32W)
        if not kernel32.Process32FirstW(snap, ctypes.byref(entry)):
            return 0
        while True:
            pid = int(entry.th32ProcessID)
            exe_name = (entry.szExeFile or "").lower()
            if pid not in skip and exe_name in _ALLOWED_BROWSER_EXES:
                cmd = _get_process_command_line(pid)
                if _command_matches_profile_dir(cmd, profile_str):
                    hproc = kernel32.OpenProcess(PROCESS_TERMINATE, False, pid)
                    if hproc:
                        try:
                            if kernel32.TerminateProcess(hproc, 0):
                                killed += 1
                        finally:
                            kernel32.CloseHandle(hproc)
            if not kernel32.Process32NextW(snap, ctypes.byref(entry)):
                break
    except Exception:
        pass
    finally:
        kernel32.CloseHandle(snap)
    return killed


def _find_desktop_layer() -> tuple[int, int]:
    """
    Universal Windows 10 + Windows 11 (23H2 / 24H2 / 25H2 RaisedDesktop) resolver.
    Returns (parent_hwnd, insert_after_hwnd). Never returns an unverified bare Progman.
    """
    progman = user32.FindWindowW("Progman", "Program Manager")
    if not progman:
        progman = user32.FindWindowW("Progman", None)
    if not progman:
        return 0, 0

    shell_in_prog = user32.FindWindowExW(progman, 0, "SHELLDLL_DefView", None)
    workerw_in_prog = user32.FindWindowExW(progman, 0, "WorkerW", None)
    if not (shell_in_prog and workerw_in_prog):
        res = ctypes.c_ulonglong(0)
        user32.SendMessageTimeoutW(progman, 0x052C, 0xD, 0x1, 0x0, 1000, ctypes.byref(res))
        user32.SendMessageTimeoutW(progman, 0x052C, 0x0, 0x0, 0x0, 1000, ctypes.byref(res))
        time.sleep(0.15)
        shell_in_prog = user32.FindWindowExW(progman, 0, "SHELLDLL_DefView", None)
        workerw_in_prog = user32.FindWindowExW(progman, 0, "WorkerW", None)

    # Windows 11 24H2/25H2 RaisedDesktop: parent directly to Progman right after SHELLDLL_DefView
    # so the child sits between desktop icons (z=0) and WorkerW background, inside WS_CLIPCHILDREN Progman.
    if shell_in_prog and workerw_in_prog:
        _log(f"Win11 RaisedDesktop detected: progman={hex(progman)} shell={hex(shell_in_prog)} workerw={hex(workerw_in_prog)}")
        return progman, shell_in_prog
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

    _log("ERROR: Desktop layer (SHELLDLL_DefView/WorkerW) not ready.")
    return 0, 0


def _list_browser_hwnds() -> set[int]:
    hwnds: set[int] = set()
    cls_buf = ctypes.create_unicode_buffer(128)

    @ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
    def enum_cb(hwnd, _lparam):
        user32.GetClassNameW(hwnd, cls_buf, 128)
        if cls_buf.value == "Chrome_WidgetWin_1":
            hwnds.add(hwnd)
        return True

    user32.EnumWindows(enum_cb, 0)
    return hwnds


def _find_verified_wallpaper_hwnd(exclude_hwnds: Optional[set[int]] = None, require_visible: bool = False) -> int:
    """
    Strictly locates ONLY our spawned Chromium wallpaper host window (`Chrome_WidgetWin_1`
    owned by msedge.exe/chrome.exe with exact title WALLPAPER_WINDOW_TITLE).
    Never matches Antigravity IDE, File Explorer, VS Code, or user browser tabs.
    """
    found = [0]
    cls_buf = ctypes.create_unicode_buffer(128)
    title_buf = ctypes.create_unicode_buffer(512)
    excluded = exclude_hwnds or set()

    @ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
    def enum_cb(hwnd, _lparam):
        if hwnd in excluded:
            return True
        if require_visible and not user32.IsWindowVisible(hwnd):
            return True
        user32.GetClassNameW(hwnd, cls_buf, 128)
        if cls_buf.value != "Chrome_WidgetWin_1":
            return True
        user32.GetWindowTextW(hwnd, title_buf, 512)
        if title_buf.value.strip() != WALLPAPER_WINDOW_TITLE:
            return True
        pid = wt.DWORD(0)
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if _is_browser_exe_pid(pid.value):
            found[0] = hwnd
            return False
        return True

    user32.EnumWindows(enum_cb, 0)
    return found[0]


def _find_preview_hwnd() -> int:
    """Find only the app's dedicated Chromium preview window."""
    found = [0]
    cls_buf = ctypes.create_unicode_buffer(128)
    title_buf = ctypes.create_unicode_buffer(512)

    @ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
    def enum_cb(hwnd, _lparam):
        user32.GetClassNameW(hwnd, cls_buf, 128)
        user32.GetWindowTextW(hwnd, title_buf, 512)
        if cls_buf.value == "Chrome_WidgetWin_1" and title_buf.value.strip() == PREVIEW_WINDOW_TITLE:
            pid = wt.DWORD(0)
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if _is_browser_exe_pid(pid.value):
                found[0] = hwnd
                return False
        return True

    user32.EnumWindows(enum_cb, 0)
    return found[0]


def _is_verified_wallpaper_hwnd(hwnd: int) -> bool:
    if not hwnd or not user32.IsWindow(hwnd):
        return False
    cls_buf = ctypes.create_unicode_buffer(128)
    title_buf = ctypes.create_unicode_buffer(512)
    user32.GetClassNameW(hwnd, cls_buf, 128)
    user32.GetWindowTextW(hwnd, title_buf, 512)
    pid = wt.DWORD(0)
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return (
        cls_buf.value == "Chrome_WidgetWin_1"
        and title_buf.value.strip() == WALLPAPER_WINDOW_TITLE
        and _is_browser_exe_pid(pid.value)
    )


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


def get_monitor_layout() -> dict:
    """Return physical monitor rectangles relative to the virtual desktop origin."""
    x, y = user32.GetSystemMetrics(76), user32.GetSystemMetrics(77)
    width, height = user32.GetSystemMetrics(78), user32.GetSystemMetrics(79)
    if width <= 0 or height <= 0:
        x, y = 0, 0
        width, height = user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)
    monitors = []

    @MONITORENUMPROC
    def collect(handle, _dc, _rect, _data):
        info = MONITORINFO()
        info.cbSize = ctypes.sizeof(MONITORINFO)
        if user32.GetMonitorInfoW(handle, ctypes.byref(info)):
            rect = info.rcMonitor
            monitors.append({"x": rect.left - x, "y": rect.top - y,
                             "width": rect.right - rect.left, "height": rect.bottom - rect.top,
                             "primary": bool(info.dwFlags & 1)})
        return True

    user32.EnumDisplayMonitors(None, None, collect, 0)
    monitors.sort(key=lambda m: (not m["primary"], m["x"], m["y"]))
    if not monitors:
        monitors = [{"x": 0, "y": 0, "width": width, "height": height, "primary": True}]
    return {"x": x, "y": y, "width": width, "height": height, "monitors": monitors}


class DesktopMouseBridge:
    """Forwards desktop clicks/hover to the WorkerW-parented wallpaper UI."""

    def __init__(self):
        self._was_down = False
        self._last_click_ts = 0.0
        self._monitor_layout = None
        self._monitor_layout_at = 0.0

    def poll(self, attached_hwnd: int) -> dict:
        if not attached_hwnd or not user32.IsWindow(attached_hwnd):
            self._was_down = False
            return {"on_desktop": False, "clicked": False, "down": False, "x": 0, "y": 0, "near_arrow": False, "near_island": False}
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
                return {"on_desktop": False, "clicked": False, "down": False, "x": 0, "y": 0, "near_arrow": False, "near_island": False}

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
                return {"on_desktop": False, "clicked": False, "down": False, "x": 0, "y": 0, "near_arrow": False, "near_island": False}

            if self._monitor_layout is None or now - self._monitor_layout_at >= 2.0:
                self._monitor_layout = get_monitor_layout()
                self._monitor_layout_at = now
            layout = self._monitor_layout
            rx, ry = pt.x - layout["x"], pt.y - layout["y"]
            mw, mh = layout["width"], layout["height"]

            in_mon = (0 <= rx <= mw) and (0 <= ry <= mh)
            try:
                dpi = int(user32.GetDpiForWindow(attached_hwnd)) or 96
            except Exception:
                dpi = 96
            dpi_scale = max(1.0, min(3.0, dpi / 96.0))
            primary = next((m for m in layout["monitors"] if m["primary"]), layout["monitors"][0])
            pr_right = primary["x"] + primary["width"]
            pr_mid_y = primary["y"] + primary["height"] * 0.5
            near_arrow = (
                in_mon
                and (pr_right - int(76 * dpi_scale) <= rx <= pr_right)
                and (abs(ry - pr_mid_y) <= int(76 * dpi_scale))
            )
            near_island = (
                in_mon
                and (abs(rx - (primary["x"] + primary["width"] * 0.5)) <= int(196 * dpi_scale))
                and (primary["y"] <= ry <= primary["y"] + int(164 * dpi_scale))
            )

            return {
                "on_desktop": True,
                "clicked": clicked_edge and in_mon,
                "down": bool(is_down and in_mon),
                "x": rx,
                "y": ry,
                "near_arrow": near_arrow,
                "near_island": near_island,
            }
        except Exception:
            return {"on_desktop": False, "clicked": False, "down": False, "x": 0, "y": 0, "near_arrow": False, "near_island": False}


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
            pid = entry.th32ProcessID
            name = (entry.szExeFile or "").lower()
            should_kill = name in COMPETING_WALLPAPER_EXES
            if not should_kill and name == "ui32.exe":
                img_path = _get_process_image_path(pid).lower()
                should_kill = "wallpaper_engine" in img_path or "wallpaper32" in img_path
            if should_kill and pid != own_pid:
                hproc = kernel32.OpenProcess(PROCESS_TERMINATE, False, pid)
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
        self._lock = threading.RLock()
        self.attached_hwnd: int = 0
        self.is_attached: bool = False
        self._insert_after: int = 0
        self._proc: Optional[subprocess.Popen] = None
        self._preview_proc: Optional[subprocess.Popen] = None
        self._preview_generation = 0
        self.on_preview_closed = None
        self.own_pids: set[int] = {os.getpid()}

    def snapshot_own_pids(self) -> set[int]:
        with self._lock:
            return set(self.own_pids)

    def verify_attached_alive(self) -> bool:
        with self._lock:
            if not self.is_attached:
                return False
            if self.attached_hwnd and user32.IsWindow(self.attached_hwnd):
                if self._insert_after and user32.IsWindow(self._insert_after):
                    try:
                        # Keep our wallpaper immediately below SHELLDLL_DefView so WorkerW never covers it.
                        if user32.GetWindow(self._insert_after, 2) != self.attached_hwnd:
                            user32.SetWindowPos(
                                self.attached_hwnd,
                                self._insert_after,
                                0, 0, 0, 0,
                                0x0002 | 0x0001 | SWP_NOACTIVATE,
                            )
                    except Exception:
                        pass
                return True
            self.is_attached = False
            self.attached_hwnd = 0
            self._insert_after = 0
            return False

    def sync_monitor_layout(self):
        with self._lock:
            hwnd = self.attached_hwnd
            if not self.is_attached or not hwnd or not user32.IsWindow(hwnd):
                return
            proc = self._proc
        self._parent_verified_hwnd(hwnd, proc)

    def _cleanup_failed_spawn(self, proc: Optional[subprocess.Popen], hwnd: int = 0):
        """Ensures a failed wallpaper spawn NEVER stays open on top of desktop apps."""
        if hwnd and _is_verified_wallpaper_hwnd(hwnd):
            try:
                user32.ShowWindow(hwnd, SW_HIDE)
                user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)
                time.sleep(0.15)
                if user32.IsWindow(hwnd):
                    pid = wt.DWORD(0)
                    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
                    _terminate_pid_if_browser(pid.value, self.snapshot_own_pids())
            except Exception:
                pass
        if proc is not None and proc.poll() is None:
            try:
                proc.terminate()
            except Exception:
                pass

    def close_preview(self):
        with self._lock:
            self._preview_generation += 1
            p = self._preview_proc
            self._preview_proc = None
        # Chromium can hand the launch to an existing process and exit the
        # launcher, so close the verified preview window as well.
        hwnd = _find_preview_hwnd()
        if hwnd:
            user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)
        if p is not None and p.poll() is None:
            try:
                p.terminate()
            except Exception:
                pass

    def launch_window(self, url: str, wallpaper_mode: bool = False) -> dict:
        exe = _find_browser_exe()
        if not exe:
            return {"ok": False, "error": "Microsoft Edge or Google Chrome not found."}

        if wallpaper_mode:
            with self._lock:
                self.detach()
                profile_path = DATA_DIR / ".wallpaper_profile"
                if _cleanup_orphaned_profile_browsers(profile_path) > 0:
                    time.sleep(0.15)
                existing_hwnds = _list_browser_hwnds()
                _enable_dpi_awareness()
                layout = get_monitor_layout()
                w, h = layout["width"], layout["height"]
                profile_dir = str(profile_path)
                args = [
                    exe,
                    f"--app={url}",
                    f"--user-data-dir={profile_dir}",
                    "--disable-features=msEdgeSidebarV2",
                    "--no-first-run",
                    "--no-default-browser-check",
                    "--window-position=-32000,-32000",
                    f"--window-size={w},{h}",
                ]
                proc = subprocess.Popen(args)
                self._proc = proc
                if proc and proc.pid:
                    self.own_pids.add(proc.pid)

            res = self._attach_spawned_window(proc, existing_hwnds, wait_sec=8.0)
            if res.get("ok"):
                self.close_preview()
            return res

        # Preview Window: close prior duplicate preview and use isolated .preview_profile
        self.close_preview()
        profile_dir = str(DATA_DIR / ".preview_profile")
        args = [
            exe,
            f"--app={url}",
            f"--user-data-dir={profile_dir}",
            "--disable-features=msEdgeSidebarV2",
            "--no-first-run",
            "--no-default-browser-check",
            "--window-position=80,60",
            "--window-size=1280,760",
        ]
        proc = subprocess.Popen(args)
        with self._lock:
            self._preview_generation += 1
            generation = self._preview_generation
            self._preview_proc = proc
            if proc and proc.pid:
                self.own_pids.add(proc.pid)
        threading.Thread(target=self._watch_preview, args=(generation,), daemon=True).start()
        return {"ok": True, "attached": False}

    def _watch_preview(self, generation: int):
        # Chromium may hand a new launch to an existing process, so monitor the
        # preview window rather than only the short-lived launcher process.
        hwnd = 0
        wait_deadline = time.monotonic() + 30.0
        while time.monotonic() < wait_deadline:
            with self._lock:
                if generation != self._preview_generation:
                    return
            hwnd = _find_preview_hwnd()
            if hwnd:
                break
            time.sleep(0.25)
        if not hwnd:
            return
        while user32.IsWindow(hwnd):
            with self._lock:
                if generation != self._preview_generation:
                    return
            time.sleep(0.2)
        with self._lock:
            if generation != self._preview_generation:
                return
            self._preview_proc = None
            callback = self.on_preview_closed
        if callback:
            callback()

    def _attach_spawned_window(
        self,
        proc: Optional[subprocess.Popen],
        exclude_hwnds: Optional[set[int]] = None,
        wait_sec: float = 8.0,
    ) -> dict:
        _enable_dpi_awareness()
        hwnd = 0
        start_ts = time.monotonic()
        deadline = start_ts + wait_sec
        while time.monotonic() < deadline:
            hwnd = _find_verified_wallpaper_hwnd(exclude_hwnds=exclude_hwnds, require_visible=False)
            if not hwnd and (time.monotonic() - start_ts) >= 1.4:
                hwnd = _find_verified_wallpaper_hwnd(exclude_hwnds=None, require_visible=False)
            if hwnd:
                break
            time.sleep(0.20)

        if not hwnd:
            _log("ERROR: Timed out waiting for verified SWS::WallpaperLayer browser window.")
            self._cleanup_failed_spawn(proc, 0)
            return {"ok": False, "error": "Could not locate Spotify Wallpaper Sync wallpaper surface."}

        return self._parent_verified_hwnd(hwnd, proc)

    def attach_existing(self, title_substr: str = WALLPAPER_WINDOW_TITLE, wait_sec: float = 8.0, url: str = "") -> dict:
        # Check if an orphan SWS::WallpaperLayer browser window is already up
        hwnd = _find_verified_wallpaper_hwnd(require_visible=False)
        if hwnd:
            return self._parent_verified_hwnd(hwnd, self._proc)
        # Never hijack the Preview window or other open apps with F11:
        # spawn the dedicated ?wallpaper=1 wallpaper surface safely offscreen first.
        target_url = url or "http://127.0.0.1:8787?wallpaper=1"
        return self.launch_window(target_url, wallpaper_mode=True)

    def _parent_verified_hwnd(self, hwnd: int, proc: Optional[subprocess.Popen]) -> dict:
        if not _is_verified_wallpaper_hwnd(hwnd):
            _log(f"ABORT: Refusing to parent non-wallpaper HWND {hex(hwnd)}")
            self._cleanup_failed_spawn(proc, 0)
            return {"ok": False, "error": "Safety check rejected window ownership."}

        parent_hwnd, insert_after = _find_desktop_layer()
        if not parent_hwnd:
            _log("ERROR: Desktop Progman/WorkerW layer not available.")
            self._cleanup_failed_spawn(proc, hwnd)
            return {"ok": False, "error": "Could not locate Windows desktop wallpaper layer."}

        layout = get_monitor_layout()
        mon_x, mon_y = layout["x"], layout["y"]
        w, h = layout["width"], layout["height"]

        parent_rect = wt.RECT()
        if user32.GetWindowRect(parent_hwnd, ctypes.byref(parent_rect)):
            rel_x = mon_x - parent_rect.left
            rel_y = mon_y - parent_rect.top
        else:
            rel_x, rel_y = mon_x, mon_y

        _log(f"Attaching verified wallpaper hwnd={hex(hwnd)} to parent={hex(parent_hwnd)} insert_after={hex(insert_after)} pos=({rel_x},{rel_y}) size={w}x{h}")

        with self._lock:
            # Strip borders & extended taskbar/topmost flags while still offscreen (NO F11, NO SetForegroundWindow)
            user32.ShowWindow(hwnd, SW_HIDE)
            style = user32.GetWindowLongW(hwnd, GWL_STYLE)
            style = style & ~(
                WS_CAPTION | WS_THICKFRAME | WS_BORDER | WS_MINIMIZE | WS_MAXIMIZE | WS_MAXIMIZEBOX | WS_SYSMENU
            )
            user32.SetWindowLongW(hwnd, GWL_STYLE, style)

            ex_style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
            ex_style = (ex_style | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) & ~(
                WS_EX_APPWINDOW | WS_EX_TOPMOST | WS_EX_WINDOWEDGE | WS_EX_DLGMODALFRAME
            )
            user32.SetWindowLongW(hwnd, GWL_EXSTYLE, ex_style)
            user32.SetWindowPos(hwnd, 0, mon_x, mon_y, w, h, SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_HIDEWINDOW)

            prev_parent = user32.SetParent(hwnd, parent_hwnd)
            actual_parent = user32.GetAncestor(hwnd, GA_PARENT)
            if not prev_parent or actual_parent != parent_hwnd:
                _log(f"ERROR: SetParent verification failed (prev={hex(prev_parent or 0)}, actual={hex(actual_parent or 0)}, expected={hex(parent_hwnd)})")
                self._cleanup_failed_spawn(proc, hwnd)
                return {"ok": False, "error": "Failed to embed wallpaper behind desktop icons."}

            # Apply WS_CHILD strictly AFTER SetParent succeeds
            child_style = (user32.GetWindowLongW(hwnd, GWL_STYLE) & ~WS_POPUP) | WS_CHILD | WS_CLIPSIBLINGS | WS_VISIBLE
            user32.SetWindowLongW(hwnd, GWL_STYLE, child_style)

            z_flags = SWP_FRAMECHANGED | SWP_SHOWWINDOW | SWP_NOACTIVATE
            if not insert_after:
                z_flags |= SWP_NOZORDER
            user32.SetWindowPos(hwnd, insert_after, rel_x, rel_y, w, h, z_flags)
            user32.ShowWindow(hwnd, SW_SHOW)
            time.sleep(0.15)
            user32.SetWindowPos(hwnd, insert_after, rel_x, rel_y, w, h, z_flags)

            # Edge/Chrome --app draws a custom caption bar + thin resize frame around Chrome_RenderWidgetHostHWND.
            # Measure those exact DPI-aware client insets dynamically, offset hwnd so the web canvas hits (0,0,w,h),
            # and apply SetWindowRgn so the minimize/maximize/close titlebar and borders are 100% invisible.
            left_pad = top_pad = right_pad = bottom_pad = 0
            rwh_deadline = time.monotonic() + 1.0
            while time.monotonic() < rwh_deadline:
                rwh = user32.FindWindowExW(hwnd, 0, "Chrome_RenderWidgetHostHWND", None)
                if rwh:
                    wr = wt.RECT()
                    rr = wt.RECT()
                    if user32.GetWindowRect(hwnd, ctypes.byref(wr)) and user32.GetWindowRect(rwh, ctypes.byref(rr)):
                        if (rr.right - rr.left) > 100 and (rr.bottom - rr.top) > 100:
                            left_pad = max(0, min(32, rr.left - wr.left))
                            top_pad = max(0, min(96, rr.top - wr.top))
                            right_pad = max(0, min(32, wr.right - rr.right))
                            bottom_pad = max(0, min(32, wr.bottom - rr.bottom))
                            break
                time.sleep(0.05)

            if top_pad > 0 or left_pad > 0 or right_pad > 0 or bottom_pad > 0:
                ext_x = rel_x - left_pad
                ext_y = rel_y - top_pad
                ext_w = w + left_pad + right_pad
                ext_h = h + top_pad + bottom_pad
                user32.SetWindowPos(hwnd, insert_after, ext_x, ext_y, ext_w, ext_h, z_flags)
                rgn = gdi32.CreateRectRgn(left_pad, top_pad, left_pad + w, top_pad + h)
                if rgn and not user32.SetWindowRgn(hwnd, rgn, True):
                    gdi32.DeleteObject(rgn)
                time.sleep(0.08)
                _log(f"Cropped Chromium frame insets=({left_pad},{top_pad},{right_pad},{bottom_pad}) -> canvas {w}x{h}")

            if user32.GetAncestor(hwnd, GA_PARENT) != parent_hwnd or not user32.IsWindow(hwnd):
                _log("ERROR: Wallpaper lost parent after positioning; tearing down safely.")
                self._cleanup_failed_spawn(proc, hwnd)
                return {"ok": False, "error": "Desktop shell rejected wallpaper window."}

            self.attached_hwnd = hwnd
            self.is_attached = True
            self._insert_after = insert_after
            pid = wt.DWORD(0)
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if pid.value:
                self.own_pids.add(pid.value)

        _log("Attached successfully!")
        return {"ok": True, "attached": True, "width": w, "height": h, "monitors": layout["monitors"]}

    def detach(self) -> dict:
        with self._lock:
            hwnd = self.attached_hwnd
            if not hwnd or not _is_verified_wallpaper_hwnd(hwnd):
                hwnd = _find_verified_wallpaper_hwnd(require_visible=False)

            if hwnd and _is_verified_wallpaper_hwnd(hwnd):
                try:
                    user32.SetWindowRgn(hwnd, 0, False)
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
                        _terminate_pid_if_browser(pid.value, set(self.own_pids))
                except Exception:
                    pass

            if self._proc is not None and self._proc.poll() is None:
                try:
                    self._proc.terminate()
                except Exception:
                    pass
            _cleanup_orphaned_profile_browsers(DATA_DIR / ".wallpaper_profile")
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
