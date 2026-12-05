import ctypes
import ctypes.wintypes as wt
import os
import re
import time
import urllib.parse
import uuid
from typing import Optional
import aiohttp

SUPPORTED_MEDIA_EXES = {
    "spotify.exe": "Spotify",
    "chrome.exe": "Chrome",
    "msedge.exe": "Edge",
    "brave.exe": "Brave",
    "opera.exe": "Opera",
    "firefox.exe": "Firefox",
    "vivaldi.exe": "Vivaldi",
}

_BROWSER_EXES = {
    "chrome.exe",
    "msedge.exe",
    "brave.exe",
    "opera.exe",
    "firefox.exe",
    "vivaldi.exe",
}

_NON_SPOTIFY_TITLE_RE = re.compile(
    r"\b(aniwave|hianime|9anime|gogoanime|zoro\.to|aniwatch|crunchyroll|funimation|hidive|bilibili|netflix|disney\+|prime\s*video|twitch|youtube(?:\s+music)?|apple\s*music|tidal|soundcloud|dailymotion|vimeo)\b"
    r"|\b(?:episode|ep)\s*\d+\b|\bs\d{1,2}\s*e\d{1,2}\b|\.(?:mp4|mkv|webm|avi|mov)\b",
    re.I,
)

_BROWSER_SUFFIX_RE = re.compile(
    r"\s+[-—]\s+(Google Chrome|Microsoft\s*Edge|Mozilla Firefox|Brave|Opera|Vivaldi)(?:\s*\(.*\))?$",
    re.I,
)
_LEADING_COUNT_RE = re.compile(r"^\(\d+\)\s*")
_IGNORED_TITLES = {
    "spotify",
    "spotify free",
    "spotify premium",
    "spotify - web player",
    "web player",
    "youtube",
    "youtube music",
    "new tab",
    "settings",
    "extensions",
    "downloads",
    "history",
    "apple music",
    "tidal",
}

_VK_MEDIA_NEXT = 0xB0
_VK_MEDIA_PREV = 0xB1
_VK_MEDIA_PLAY_PAUSE = 0xB3
_KEYEVENTF_KEYUP = 0x0002

if os.name == "nt":
    _user32 = ctypes.windll.user32
    _kernel32 = ctypes.windll.kernel32
    _ole32 = ctypes.windll.ole32

    _user32.EnumWindows.argtypes = [ctypes.c_void_p, wt.LPARAM]
    _user32.EnumWindows.restype = wt.BOOL
    _user32.IsWindowVisible.argtypes = [wt.HWND]
    _user32.IsWindowVisible.restype = wt.BOOL
    _user32.GetWindowTextW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]
    _user32.GetWindowTextW.restype = ctypes.c_int
    _user32.GetWindowThreadProcessId.argtypes = [wt.HWND, ctypes.POINTER(wt.DWORD)]
    _user32.GetWindowThreadProcessId.restype = wt.DWORD
    _user32.keybd_event.argtypes = [ctypes.c_ubyte, ctypes.c_ubyte, wt.DWORD, ctypes.c_void_p]
    _user32.keybd_event.restype = None

    _kernel32.OpenProcess.argtypes = [wt.DWORD, wt.BOOL, wt.DWORD]
    _kernel32.OpenProcess.restype = wt.HANDLE
    _kernel32.CloseHandle.argtypes = [wt.HANDLE]
    _kernel32.CloseHandle.restype = wt.BOOL
    _kernel32.QueryFullProcessImageNameW.argtypes = [wt.HANDLE, wt.DWORD, wt.LPWSTR, ctypes.POINTER(wt.DWORD)]
    _kernel32.QueryFullProcessImageNameW.restype = wt.BOOL

    class _GUID(ctypes.Structure):
        _fields_ = [
            ("Data1", wt.DWORD),
            ("Data2", wt.WORD),
            ("Data3", wt.WORD),
            ("Data4", ctypes.c_ubyte * 8),
        ]

        def __init__(self, spec: str):
            u = uuid.UUID(spec)
            super().__init__()
            self.Data1, self.Data2, self.Data3 = u.fields[:3]
            for i, b in enumerate(u.bytes[8:]):
                self.Data4[i] = b

    _CLSID_MMDeviceEnumerator = _GUID("{BCDE0395-E52F-467C-8E3D-C4579291692E}")
    _IID_IMMDeviceEnumerator = _GUID("{A95664D2-9614-4F35-A746-DE8DB63617E6}")
    _IID_IAudioSessionManager2 = _GUID("{77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F}")
    _IID_IAudioSessionControl2 = _GUID("{bfb7ff88-7239-4fc9-8fa2-07c950be9c6d}")
    _IID_IAudioMeterInformation = _GUID("{C02216F6-8C67-4B5B-9D00-D008E73E0064}")

    def _vtable_call(ptr: ctypes.c_void_p, index: int, restype, *argtypes):
        vtable = ctypes.cast(ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
        return ctypes.WINFUNCTYPE(restype, ctypes.c_void_p, *argtypes)(vtable[index])

    def _release_com(ptr: ctypes.c_void_p):
        if ptr:
            try:
                _vtable_call(ptr, 2, wt.ULONG)(ptr)
            except Exception:
                pass
else:
    _user32 = _kernel32 = _ole32 = None


def _exe_basename(pid: int) -> str:
    if os.name != "nt" or not pid:
        return ""
    hproc = _kernel32.OpenProcess(0x1000, False, pid)
    if not hproc:
        return ""
    try:
        buf = ctypes.create_unicode_buffer(512)
        sz = wt.DWORD(512)
        if _kernel32.QueryFullProcessImageNameW(hproc, 0, buf, ctypes.byref(sz)):
            return os.path.basename(buf.value).lower()
    except Exception:
        pass
    finally:
        _kernel32.CloseHandle(hproc)
    return ""


def parse_media_window_title(exe_name: str, window_title: str) -> Optional[dict]:
    """
    Extracts normalized song metadata from a verified media player or browser window title.
    Returns {title, artist, source_app} or None if the window is non-media/idle.
    """
    exe_l = (exe_name or "").strip().lower()
    if exe_l not in SUPPORTED_MEDIA_EXES:
        return None
    raw = (window_title or "").strip()
    if not raw:
        return None
    low = raw.lower()
    if "sws::wallpaperlayer" in low or "spotify wallpaper sync" in low:
        return None

    is_spotify_desktop = exe_l == "spotify.exe"
    cleaned = raw if is_spotify_desktop else _BROWSER_SUFFIX_RE.sub("", raw).strip()
    cleaned = _LEADING_COUNT_RE.sub("", cleaned).strip()
    if not cleaned or cleaned.lower() in _IGNORED_TITLES:
        return None

    source_app = SUPPORTED_MEDIA_EXES[exe_l]

    if is_spotify_desktop:
        if " - " not in cleaned:
            return None
        artist, title = cleaned.split(" - ", 1)
        title, artist = title.strip(), artist.strip()
        if not title or not artist:
            return None
        return {"title": title, "artist": artist, "source_app": source_app}

    if _NON_SPOTIFY_TITLE_RE.search(cleaned):
        return None

    # Spotify Web Player format ONLY: "Track Title • Artist A, Artist B" (bullet U+2022 or middle dot U+00B7)
    for sep in (" \u2022 ", " \u00b7 "):
        if sep in cleaned:
            title, artist = cleaned.split(sep, 1)
            title, artist = title.strip(), artist.strip()
            if (
                title
                and artist
                and title.lower() not in _IGNORED_TITLES
                and not _NON_SPOTIFY_TITLE_RE.search(f"{title} {artist}")
            ):
                return {"title": title, "artist": artist, "source_app": f"{source_app} (Spotify Web)"}

    return None


def read_coreaudio_active_exes() -> dict[str, tuple[bool, float]]:
    """
    Returns {exe_basename_lower: (is_session_active, max_peak)} from the Windows default
    render endpoint using pure ctypes CoreAudio COM interfaces.
    """
    if os.name != "nt":
        return {}
    out: dict[str, tuple[bool, float]] = {}
    hr = _ole32.CoInitializeEx(None, 0x0)
    enum_ptr = dev_ptr = mgr_ptr = ses_enum = None
    try:
        enum_ptr = ctypes.c_void_p()
        if _ole32.CoCreateInstance(
            ctypes.byref(_CLSID_MMDeviceEnumerator),
            None,
            23,
            ctypes.byref(_IID_IMMDeviceEnumerator),
            ctypes.byref(enum_ptr),
        ) != 0:
            return {}
        dev_ptr = ctypes.c_void_p()
        if _vtable_call(enum_ptr, 4, ctypes.c_long, ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p))(
            enum_ptr, 0, 1, ctypes.byref(dev_ptr)
        ) != 0:
            return {}
        mgr_ptr = ctypes.c_void_p()
        if _vtable_call(
            dev_ptr, 3, ctypes.c_long, ctypes.POINTER(_GUID), wt.DWORD, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)
        )(dev_ptr, ctypes.byref(_IID_IAudioSessionManager2), 23, None, ctypes.byref(mgr_ptr)) != 0:
            return {}
        ses_enum = ctypes.c_void_p()
        if _vtable_call(mgr_ptr, 5, ctypes.c_long, ctypes.POINTER(ctypes.c_void_p))(mgr_ptr, ctypes.byref(ses_enum)) != 0:
            return {}
        cnt = ctypes.c_int(0)
        if _vtable_call(ses_enum, 3, ctypes.c_long, ctypes.POINTER(ctypes.c_int))(ses_enum, ctypes.byref(cnt)) != 0:
            return {}

        for i in range(max(0, cnt.value)):
            ctl = ctl2 = meter = None
            try:
                ctl = ctypes.c_void_p()
                if _vtable_call(ses_enum, 4, ctypes.c_long, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p))(
                    ses_enum, i, ctypes.byref(ctl)
                ) != 0 or not ctl:
                    continue
                ctl2 = ctypes.c_void_p()
                if _vtable_call(ctl, 0, ctypes.c_long, ctypes.POINTER(_GUID), ctypes.POINTER(ctypes.c_void_p))(
                    ctl, ctypes.byref(_IID_IAudioSessionControl2), ctypes.byref(ctl2)
                ) != 0 or not ctl2:
                    continue
                state = ctypes.c_int(0)
                _vtable_call(ctl, 3, ctypes.c_long, ctypes.POINTER(ctypes.c_int))(ctl, ctypes.byref(state))
                pid = wt.DWORD(0)
                _vtable_call(ctl2, 14, ctypes.c_long, ctypes.POINTER(wt.DWORD))(ctl2, ctypes.byref(pid))
                peak = ctypes.c_float(0.0)
                meter = ctypes.c_void_p()
                if _vtable_call(ctl, 0, ctypes.c_long, ctypes.POINTER(_GUID), ctypes.POINTER(ctypes.c_void_p))(
                    ctl, ctypes.byref(_IID_IAudioMeterInformation), ctypes.byref(meter)
                ) == 0 and meter:
                    _vtable_call(meter, 3, ctypes.c_long, ctypes.POINTER(ctypes.c_float))(meter, ctypes.byref(peak))
                exe = _exe_basename(pid.value)
                if exe:
                    prev_act, prev_pk = out.get(exe, (False, 0.0))
                    is_act = prev_act or (state.value == 1)
                    out[exe] = (is_act, max(prev_pk, float(peak.value)))
            finally:
                _release_com(meter)
                _release_com(ctl2)
                _release_com(ctl)
    except Exception:
        return {}
    finally:
        _release_com(ses_enum)
        _release_com(mgr_ptr)
        _release_com(dev_ptr)
        _release_com(enum_ptr)
        if hr in (0, 1):
            _ole32.CoUninitialize()
    return out


def list_browser_window_titles() -> list[tuple[str, str]]:
    """Returns [(exe_name_lower, window_title)] for visible browser windows."""
    if os.name != "nt":
        return []
    titles: list[tuple[str, str]] = []
    pid_exe_cache: dict[int, str] = {}
    title_buf = ctypes.create_unicode_buffer(512)

    @ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
    def enum_cb(hwnd, _lparam):
        if not _user32.IsWindowVisible(hwnd):
            return True
        _user32.GetWindowTextW(hwnd, title_buf, 512)
        if not title_buf.value:
            return True
        low = title_buf.value.lower()
        if "sws::wallpaperlayer" in low or "spotify wallpaper sync" in low:
            return True
        pid = wt.DWORD(0)
        _user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value not in pid_exe_cache:
            pid_exe_cache[pid.value] = _exe_basename(pid.value)
        exe = pid_exe_cache[pid.value]
        if exe in _BROWSER_EXES:
            titles.append((exe, title_buf.value.strip()))
        return True

    try:
        _user32.EnumWindows(enum_cb, 0)
    except Exception:
        pass
    return titles


def is_spotify_audio_active(expected_exe: Optional[str] = None) -> bool:
    """
    Verifies via Windows CoreAudio per-session meters that the target Spotify process
    is actually outputting audio, preventing anime/browser videos from driving visuals.
    """
    if os.name != "nt":
        return True
    audio_map = read_coreaudio_active_exes()
    if not audio_map:
        return True
    target = (expected_exe or "").strip().lower()
    if not target or "spotify" in target:
        for exe_name, (ses_active, peak) in audio_map.items():
            if "spotify" in exe_name and (ses_active or peak > 0.0001):
                return True
        return False
    ses_active, peak = audio_map.get(target, (False, 0.0))
    return bool(ses_active or peak > 0.0001)


def probe_fallback_media() -> Optional[dict]:
    """
    Synchronous Win32 + CoreAudio fallback scan used only when GSMTC times out or finds no session.
    Reads verified browser/Spotify window titles paired with per-EXE active audio session state.
    """
    if os.name != "nt":
        return None
    audio_map = read_coreaudio_active_exes()
    pid_exe_cache: dict[int, str] = {}
    matches: list[tuple[int, dict]] = []
    title_buf = ctypes.create_unicode_buffer(512)

    @ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
    def enum_cb(hwnd, _lparam):
        if not _user32.IsWindowVisible(hwnd):
            return True
        _user32.GetWindowTextW(hwnd, title_buf, 512)
        if not title_buf.value:
            return True
        pid = wt.DWORD(0)
        _user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value not in pid_exe_cache:
            pid_exe_cache[pid.value] = _exe_basename(pid.value)
        exe = pid_exe_cache[pid.value]
        parsed = parse_media_window_title(exe, title_buf.value)
        if not parsed:
            return True
        ses_active, peak = audio_map.get(exe, (False, 0.0))
        is_playing = ses_active or peak > 0.00015
        priority = (20 if is_playing else 0) + (5 if exe == "spotify.exe" else 2) + (3 if peak > 0.00015 else 0)
        matches.append((
            priority,
            {
                "title": parsed["title"],
                "artist": parsed["artist"],
                "source_app": parsed["source_app"],
                "exe_name": exe,
                "is_playing": is_playing,
            },
        ))
        return True

    _user32.EnumWindows(enum_cb, 0)
    if not matches:
        return None
    matches.sort(key=lambda item: item[0], reverse=True)
    return matches[0][1]


def send_media_key_fallback(command: str) -> dict:
    """Sends standard Windows media key events when GSMTC session handles are unavailable."""
    if os.name != "nt":
        return {"ok": False, "error": "Unsupported platform"}
    vk_map = {
        "play": _VK_MEDIA_PLAY_PAUSE,
        "pause": _VK_MEDIA_PLAY_PAUSE,
        "toggle": _VK_MEDIA_PLAY_PAUSE,
        "next": _VK_MEDIA_NEXT,
        "previous": _VK_MEDIA_PREV,
    }
    vk = vk_map.get(command)
    if vk is None:
        return {"ok": False, "error": "Unknown playback command"}
    try:
        _user32.keybd_event(vk, 0, 0, None)
        _user32.keybd_event(vk, 0, _KEYEVENTF_KEYUP, None)
        return {"ok": True, "error": None}
    except Exception as exc:
        return {"ok": False, "error": f"Media key dispatch failed: {exc}"}


def check_npsmsvc_health() -> tuple[bool, str]:
    """Quick check whether NPSMSvc is running AND answering WinRT GSMTC within 0.5s."""
    if os.name != "nt":
        return True, "Non-Windows"
    svc_info = "NPSMSvc"
    try:
        import subprocess
        out = subprocess.check_output(
            ["powershell", "-NoProfile", "-Command",
             "$s = Get-Service 'NPSMSvc*' -ErrorAction SilentlyContinue | Select-Object -First 1; "
             "if ($s) { \"$($s.Name)|$($s.Status)\" }"],
            creationflags=0x08000000,
            timeout=2.5,
            text=True,
        ).strip()
        if out:
            svc_info = out
    except Exception as exc:
        svc_info = str(exc)

    try:
        from winrt.windows.media.control import GlobalSystemMediaTransportControlsSessionManager as MM
        op = MM.request_async()
        deadline = time.monotonic() + 0.5
        while int(op.status) == 0 and time.monotonic() < deadline:
            time.sleep(0.02)
        if int(op.status) == 1:
            return True, f"{svc_info} (Responsive)"
        try:
            op.cancel()
        except Exception:
            pass
        return False, f"{svc_info} (Hung -> Fallback)"
    except Exception as exc:
        return False, f"{svc_info} ({type(exc).__name__})"


def _pick_best_itunes_result(results: list[dict], title: str, artist: str) -> Optional[dict]:
    tl = (title or "").strip().lower()
    al = (artist or "").strip().lower()
    artist_tokens = [tok for tok in re.split(r"[\s,&/+-]+", al) if len(tok) >= 2]
    best_item = None
    best_score = -10**6
    for idx, item in enumerate(results):
        tn = (item.get("trackName") or "").strip().lower()
        an = (item.get("artistName") or "").strip().lower()
        title_hit = bool(tl and (tn == tl or tl in tn or tn in tl))
        artist_hit = bool(al and (al == an or al in an or an in al or any(tok in an for tok in artist_tokens)))
        if tl and not title_hit:
            continue
        if al and not artist_hit:
            continue
        score = -idx
        if tl and tn == tl:
            score += 40
        elif title_hit:
            score += 20
        if al and (al == an or al in an or an in al):
            score += 35
        elif artist_hit:
            score += 15
        if "karaoke" in tn or "karaoke" in an or "tribute" in an:
            score -= 25
        if score > best_score:
            best_score = score
            best_item = item
    return best_item


async def fetch_itunes_track_metadata(title: str, artist: str) -> Optional[dict]:
    """
    Looks up album name, duration, and 600x600 artwork bytes from iTunes Search API
    when fallback mode lacks WinRT artwork/duration.
    """
    q = f"{artist} {title}".strip()
    if not q:
        return None
    url = "https://itunes.apple.com/search?" + urllib.parse.urlencode({
        "term": q,
        "media": "music",
        "limit": 5,
    })
    timeout = aiohttp.ClientTimeout(total=14.0)
    try:
        async with aiohttp.ClientSession(timeout=timeout, trust_env=True) as session:
            async with session.get(url, timeout=aiohttp.ClientTimeout(total=6.0)) as resp:
                if resp.status != 200:
                    return None
                payload = await resp.json(content_type=None)
                results = payload.get("results") or []
                if not results:
                    return None
                item = _pick_best_itunes_result(results, title, artist)
                if not item:
                    return None
                art_url = (item.get("artworkUrl100") or item.get("artworkUrl60") or "").strip()
                raw_art: Optional[bytes] = None
                if art_url:
                    candidates = []
                    for sz in ("1200x1200bb", "600x600bb", "300x300bb"):
                        scaled = re.sub(r"\d+x\d+bb", sz, art_url)
                        if scaled not in candidates:
                            candidates.append(scaled)
                    if art_url not in candidates:
                        candidates.append(art_url)
                    for cand_url in candidates:
                        try:
                            async with session.get(cand_url, timeout=aiohttp.ClientTimeout(total=5.0)) as aresp:
                                if aresp.status == 200:
                                    buf = bytearray()
                                    too_large = False
                                    async for piece in aresp.content.iter_chunked(65536):
                                        buf.extend(piece)
                                        if len(buf) > 8_000_000:
                                            too_large = True
                                            break
                                    if not too_large and len(buf) > 0:
                                        raw_art = bytes(buf)
                                        break
                        except Exception:
                            continue
                dur_ms = item.get("trackTimeMillis") or 0
                return {
                    "album": (item.get("collectionName") or "").strip(),
                    "duration_sec": round(float(dur_ms) / 1000.0, 2) if dur_ms > 0 else 0.0,
                    "artwork_bytes": raw_art,
                }
    except Exception:
        return None
