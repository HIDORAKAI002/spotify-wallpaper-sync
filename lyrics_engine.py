import asyncio
import json
import os
import re
import sys
from pathlib import Path
from typing import Optional
import aiohttp

if getattr(sys, "frozen", False):
    DATA_DIR = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "SpotifyWallpaperSync"
    DATA_DIR.mkdir(parents=True, exist_ok=True)
else:
    DATA_DIR = Path(__file__).resolve().parent
CACHE_PATH = DATA_DIR / "lyrics_cache.json"
CACHE_VERSION = 3

LINE_TAG_RE = re.compile(r"\[(\d+):(\d+(?:\.\d+)?)\]")
WORD_TAG_RE = re.compile(r"<(\d+):(\d+(?:\.\d+)?)>\s*([^<]+)")


def _clean_query(text: str) -> str:
    text = re.sub(r"\(.*?\)|\[.*?\]", "", text or "")
    text = re.sub(
        r"\s*[-|—]\s*(remastered|radio edit|live|single version|slowed(\s*(and|&|\+)\s*reverb)?|reverb|sped\s*up|nightcore|instrumental|acoustic|karaoke|lofi|8d(\s*audio)?|tiktok.*|official.*|audio|feat\..*).*",
        "",
        text,
        flags=re.I,
    )
    return text.strip()


def parse_lrc_to_events(synced_lrc: str, duration_sec: float = 210.0) -> dict:
    """
    Parses LRC synced lyrics into both:
      - lines: [{ start, end, text }]
      - words: [{ start, end, text, line_idx, word_idx, line_len }]
    Supports both enhanced word-level LRC (<mm:ss.xx>) and standard line-level LRC
    (automatically distributing word timings proportionally by word weight!).
    """
    raw_lines = []
    for raw in (synced_lrc or "").splitlines():
        line = raw.strip()
        tags = list(LINE_TAG_RE.finditer(line))
        if not tags:
            continue
        body = LINE_TAG_RE.sub("", line).strip()
        for m in tags:
            t = int(m.group(1)) * 60.0 + float(m.group(2))
            raw_lines.append((t, body))

    raw_lines.sort(key=lambda x: x[0])
    if not raw_lines:
        return {"lines": [], "words": []}

    lines = []
    words = []

    for idx, (start_t, body) in enumerate(raw_lines):
        if not body:
            continue
        next_t = raw_lines[idx + 1][0] if idx + 1 < len(raw_lines) else (max(duration_sec, start_t + 4.0))
        # Strip inline enhanced-LRC tags before estimating spoken duration
        plain_body = re.sub(r"<\d+:\d+(?:\.\d+)?>\s*", "", body).strip()
        gap = max(0.4, next_t - start_t)
        active_dur = min(gap * 0.88, max(1.1, len(plain_body) * 0.068 + 0.35))
        end_t = start_t + active_dur

        # Check for enhanced word-level tags <mm:ss.xx>
        word_matches = [(wm, ws, wtxt.strip()) for wm, ws, wtxt in WORD_TAG_RE.findall(body) if wtxt.strip()]
        if word_matches:
            clean_text = " ".join(w[2] for w in word_matches)
            last_wt = int(word_matches[-1][0]) * 60.0 + float(word_matches[-1][1])
            line_end = max(end_t, last_wt + 0.35)
            lines.append({"idx": len(lines), "start": round(start_t, 3), "end": round(line_end, 3), "text": clean_text})
            line_idx = len(lines) - 1
            for w_idx, (wm, ws, wtxt) in enumerate(word_matches):
                wt = int(wm) * 60.0 + float(ws)
                wnext = (
                    int(word_matches[w_idx + 1][0]) * 60.0 + float(word_matches[w_idx + 1][1])
                    if w_idx + 1 < len(word_matches)
                    else line_end
                )
                words.append({
                    "id": f"{line_idx}-{w_idx}",
                    "text": wtxt,
                    "start": round(wt, 3),
                    "end": round(max(wt + 0.25, wnext), 3),
                    "line_idx": line_idx,
                    "word_idx": w_idx,
                    "line_len": len(word_matches),
                })
        else:
            line_idx = len(lines)
            lines.append({"idx": line_idx, "start": round(start_t, 3), "end": round(end_t, 3), "text": body})
            tokens = [tok for tok in body.split() if tok.strip()]
            if not tokens:
                continue
            # Weight each word by syllable/char length + punctuation breath pauses
            speak_weights = []
            breath_weights = []
            for tok in tokens:
                clean_len = len(re.sub(r"[^\w]", "", tok))
                speak_weights.append(max(2.0, clean_len + 1.2))
                if tok.endswith(("...", ".", "!", "?")):
                    breath_weights.append(4.8)
                elif tok.endswith((",", ";", ":", "—", "-")):
                    breath_weights.append(2.8)
                else:
                    breath_weights.append(0.4)
            total_w = sum(speak_weights) + sum(breath_weights)
            cursor = start_t
            for w_idx, (tok, sw, bw) in enumerate(zip(tokens, speak_weights, breath_weights)):
                wdur = (sw / total_w) * active_dur
                pause = (bw / total_w) * active_dur
                words.append({
                    "id": f"{line_idx}-{w_idx}",
                    "text": tok,
                    "start": round(cursor, 3),
                    "end": round(cursor + max(0.18, wdur), 3),
                    "line_idx": line_idx,
                    "word_idx": w_idx,
                    "line_len": len(tokens),
                })
                cursor += wdur + pause

    return {"lines": lines, "words": words}


def build_demo_lyrics() -> dict:
    demo_lrc = """
[00:00.50] The fox jumped over the neon fence
[00:04.20] Shooting stars trace every single word
[00:08.00] Bass drops ripple through the midnight sky
[00:11.80] Follow the comet as the rhythm climbs
[00:15.60] Glowing constellations across your screen
[00:19.40] Every beat ignites a brand new spark
[00:23.20] Dancing in the static of the stereo light
[00:27.00] Play any track on Spotify to sync live
"""
    return parse_lrc_to_events(demo_lrc, duration_sec=32.0)


class LyricsEngine:
    def __init__(self):
        self._cache: dict = self._load_cache()

    def _load_cache(self) -> dict:
        if CACHE_PATH.exists():
            try:
                return json.loads(CACHE_PATH.read_text(encoding="utf-8"))
            except Exception:
                pass
        return {}

    def _save_cache(self):
        try:
            CACHE_PATH.write_text(json.dumps(self._cache, indent=2, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass

    async def fetch_lyrics(
        self, title: str, artist: str, album: str = "", duration_sec: float = 0.0, bypass_cache: bool = False
    ) -> dict:
        key = f"{artist.strip().lower()}::{title.strip().lower()}"
        if not title.strip():
            return {"status": "idle", "lines": [], "words": []}
        if not bypass_cache and key in self._cache and self._cache[key].get("v") == CACHE_VERSION:
            return self._cache[key]

        headers = {"User-Agent": "SpotifyWallpaperSync/1.0 (https://github.com/local)"}
        synced_lrc: Optional[str] = None
        plain_lrc: Optional[str] = None

        timeout = aiohttp.ClientTimeout(total=8)
        try:
            async with aiohttp.ClientSession(headers=headers, timeout=timeout, trust_env=True) as session:
                # 1. Exact LRCLIB lookup
                params = {
                    "track_name": title.strip(),
                    "artist_name": artist.strip(),
                }
                if album.strip():
                    params["album_name"] = album.strip()
                if duration_sec > 10:
                    params["duration"] = str(int(round(duration_sec)))

                async with session.get("https://lrclib.net/api/get", params=params) as resp:
                    if resp.status == 200:
                        data = await resp.json()
                        synced_lrc = data.get("syncedLyrics")
                        plain_lrc = data.get("plainLyrics")

                # 2. Fallback to fuzzy search if exact match missed
                if not synced_lrc:
                    q_title = _clean_query(title) or title.strip()
                    q_artist = _clean_query(artist).split(",")[0].strip() or artist.strip()
                    async with session.get(
                        "https://lrclib.net/api/search",
                        params={"track_name": q_title, "artist_name": q_artist},
                    ) as resp:
                        if resp.status == 200:
                            items = await resp.json()
                            if isinstance(items, list):
                                synced_candidates = [it for it in items if it.get("syncedLyrics")]
                                if duration_sec > 10 and synced_candidates:
                                    synced_candidates.sort(
                                        key=lambda it: abs((it.get("duration") or duration_sec) - duration_sec)
                                    )
                                if synced_candidates:
                                    synced_lrc = synced_candidates[0]["syncedLyrics"]
                                if not synced_lrc and items and not plain_lrc:
                                    plain_lrc = items[0].get("plainLyrics")

                # 3. Title-only fallback for YouTube/slowed/repost uploaders when artist differs
                if not synced_lrc and not plain_lrc:
                    q_title = _clean_query(title) or title.strip()
                    if len(q_title) >= 3:
                        async with session.get(
                            "https://lrclib.net/api/search",
                            params={"track_name": q_title},
                        ) as resp:
                            if resp.status == 200:
                                items = await resp.json()
                                if isinstance(items, list) and items:
                                    synced_candidates = [it for it in items if it.get("syncedLyrics")]
                                    if duration_sec > 20 and synced_candidates:
                                        near = [
                                            it for it in synced_candidates
                                            if abs((it.get("duration") or duration_sec) - duration_sec) <= 50
                                        ]
                                        if near:
                                            synced_candidates = near
                                        synced_candidates.sort(
                                            key=lambda it: abs((it.get("duration") or duration_sec) - duration_sec)
                                        )
                                    if synced_candidates:
                                        synced_lrc = synced_candidates[0]["syncedLyrics"]
                                    elif not plain_lrc:
                                        plain_lrc = next((it.get("plainLyrics") for it in items if it.get("plainLyrics")), None)
        except Exception as e:
            return {"status": "error", "error": str(e) or type(e).__name__, "lines": [], "words": []}

        loop = asyncio.get_running_loop()
        if synced_lrc:
            parsed = parse_lrc_to_events(synced_lrc, duration_sec=duration_sec or 210.0)
            result = {"status": "synced", "v": CACHE_VERSION, **parsed}
            self._cache[key] = result
            await loop.run_in_executor(None, self._save_cache)
            return result

        if plain_lrc:
            # Synthesize gentle timed lines from plain lyrics if no synced LRC exists
            raw_lines = [ln.strip() for ln in plain_lrc.splitlines() if ln.strip()]
            dur = duration_sec if duration_sec > 30 else max(60.0, len(raw_lines) * 3.5)
            step = (dur * 0.85) / max(1, len(raw_lines))
            fake_lrc = "\n".join(
                f"[{int((4 + i * step) // 60):02d}:{(4 + i * step) % 60:05.2f}] {ln}"
                for i, ln in enumerate(raw_lines)
            )
            parsed = parse_lrc_to_events(fake_lrc, duration_sec=dur)
            result = {"status": "estimated", "v": CACHE_VERSION, **parsed}
            self._cache[key] = result
            await loop.run_in_executor(None, self._save_cache)
            return result

        return {"status": "not_found", "lines": [], "words": []}
