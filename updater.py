import os
import re
import subprocess
import sys
import time
import webbrowser
from pathlib import Path
from typing import Optional
import aiohttp

APP_VERSION = "1.1.0"
GITHUB_REPO = "HIDORAKAI002/spotify-wallpaper-sync"
LATEST_RELEASE_API = f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest"
LATEST_RELEASE_WEB = f"https://github.com/{GITHUB_REPO}/releases/latest"


def normalize_version(tag: str) -> str:
    raw = (tag or "").strip()
    if raw.lower().startswith("v") and len(raw) > 1 and raw[1].isdigit():
        raw = raw[1:]
    return raw


def _version_tuple(tag: str) -> tuple[int, ...]:
    nums = [int(n) for n in re.findall(r"\d+", normalize_version(tag))]
    return tuple(nums) if nums else (0,)


def is_newer_version(latest_tag: str, current_tag: str) -> bool:
    return _version_tuple(latest_tag) > _version_tuple(current_tag)


def default_update_state() -> dict:
    return {
        "current_version": APP_VERSION,
        "latest_version": "",
        "update_available": False,
        "release_url": LATEST_RELEASE_WEB,
        "download_url": f"https://github.com/{GITHUB_REPO}/releases/latest/download/SpotifyWallpaperSync.exe",
        "checked_at": 0.0,
        "error": None,
    }


def _extract_exe_asset(payload: dict) -> str:
    for asset in payload.get("assets") or []:
        name = str(asset.get("name") or "").lower()
        url = str(asset.get("browser_download_url") or "")
        if name == "spotifywallpapersync.exe" and url.startswith("https://"):
            return url
    return f"https://github.com/{GITHUB_REPO}/releases/latest/download/SpotifyWallpaperSync.exe"


async def check_latest_release(current_version: str = APP_VERSION) -> dict:
    """
    Queries GitHub's latest release and compares it against the running version.
    Falls back to the HTML redirect URL if the unauthenticated API is rate-limited.
    """
    state = default_update_state()
    state["current_version"] = normalize_version(current_version)
    state["checked_at"] = time.time()

    headers = {
        "User-Agent": f"SpotifyWallpaperSync/{state['current_version']}",
        "Accept": "application/vnd.github+json",
    }
    timeout = aiohttp.ClientTimeout(total=6.5)
    try:
        async with aiohttp.ClientSession(headers=headers, timeout=timeout, trust_env=True) as session:
            async with session.get(LATEST_RELEASE_API) as resp:
                if resp.status == 200:
                    data = await resp.json(content_type=None)
                    tag = normalize_version(str(data.get("tag_name") or ""))
                    if tag:
                        state["latest_version"] = tag
                        state["update_available"] = is_newer_version(tag, state["current_version"])
                        html_url = str(data.get("html_url") or "")
                        if html_url.startswith("https://"):
                            state["release_url"] = html_url
                        state["download_url"] = _extract_exe_asset(data)
                        return state
                # Fallback via /releases/latest redirect if API returned 403/429
            async with session.get(LATEST_RELEASE_WEB, allow_redirects=False) as r2:
                loc = str(r2.headers.get("Location") or "")
                m = re.search(r"/releases/tag/([^/?#]+)", loc)
                if m:
                    tag = normalize_version(m.group(1))
                    state["latest_version"] = tag
                    state["update_available"] = is_newer_version(tag, state["current_version"])
                    state["release_url"] = loc if loc.startswith("https://") else LATEST_RELEASE_WEB
                    return state
            state["error"] = "Unable to resolve latest release tag"
    except Exception as exc:
        state["error"] = str(exc) or type(exc).__name__
    return state


def launch_self_update(update_state: Optional[dict] = None) -> dict:
    """
    Starts the standalone update workflow:
    - Uses %LOCALAPPDATA%\\SpotifyWallpaperSync\\update.ps1 if installed
    - Otherwise runs a detached PowerShell swap for frozen EXEs
    - Opens the GitHub Release page when running from source
    """
    info = update_state or default_update_state()
    if sys.platform != "win32":
        webbrowser.open(info.get("release_url") or LATEST_RELEASE_WEB)
        return {"ok": True, "mode": "browser"}

    local_dir = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "SpotifyWallpaperSync"
    installed_script = local_dir / "update.ps1"
    repo_script = Path(__file__).resolve().parent / "installer" / "update.ps1"
    script_path = installed_script if installed_script.exists() else (repo_script if repo_script.exists() else None)

    flags = 0x08000000 | 0x00000008  # CREATE_NO_WINDOW | DETACHED_PROCESS
    if getattr(sys, "frozen", False):
        if script_path is not None:
            subprocess.Popen(
                ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(script_path)],
                creationflags=flags,
                cwd=os.environ.get("TEMP", str(local_dir)),
            )
            return {"ok": True, "mode": "update_script"}

        exe_path = str(Path(sys.executable).resolve()).replace("'", "''")
        dl_url = str(info.get("download_url") or f"https://github.com/{GITHUB_REPO}/releases/latest/download/SpotifyWallpaperSync.exe")
        if not re.match(rf"^https://github\.com/{re.escape(GITHUB_REPO)}/releases/[^\s'\"`]+$", dl_url):
            dl_url = f"https://github.com/{GITHUB_REPO}/releases/latest/download/SpotifyWallpaperSync.exe"
        tmp_path = f"{exe_path}.new"
        ps_cmd = (
            f"$ErrorActionPreference='Stop'; "
            f"Invoke-WebRequest -Uri '{dl_url}' -OutFile '{tmp_path}' -UseBasicParsing; "
            f"try {{ Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8787/api/shutdown' -TimeoutSec 3 | Out-Null }} catch {{}}; "
            f"Start-Sleep -Milliseconds 1200; "
            f"Move-Item -Path '{tmp_path}' -Destination '{exe_path}' -Force; "
            f"Start-Process -FilePath '{exe_path}' -ArgumentList '--wallpaper'"
        )
        subprocess.Popen(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_cmd],
            creationflags=flags,
            cwd=os.environ.get("TEMP", str(Path.home())),
        )
        return {"ok": True, "mode": "inline_swap"}

    webbrowser.open(info.get("release_url") or LATEST_RELEASE_WEB)
    return {"ok": True, "mode": "browser"}
