(() => {
  if (location.hostname !== "open.spotify.com") return;
  const ENDPOINT = "http://127.0.0.1:8787/api/media_bridge";
  let lastSig = "";
  let lastSentAt = 0;

  function findActiveMediaElement() {
    const els = Array.from(document.querySelectorAll("video, audio"));
    const playing = els.find((el) => !el.paused && !el.ended && el.duration > 5);
    return playing || els.find((el) => el.duration > 5) || null;
  }

  function parseTitleFallback() {
    const t = (document.title || "").trim();
    for (const sep of [" \u2022 ", " \u00b7 "]) {
      if (t.includes(sep)) {
        const [title, artist] = t.split(sep);
        return { title: title.trim(), artist: (artist || "").trim() };
      }
    }
    return { title: "", artist: "" };
  }

  function collectState() {
    const ms = navigator.mediaSession?.metadata;
    const media = findActiveMediaElement();
    const fb = parseTitleFallback();
    const title = (ms?.title || fb.title || "").trim();
    const artist = (ms?.artist || fb.artist || "").trim();
    if (!title) return null;

    const artList = ms?.artwork || [];
    const bestArt = artList.length ? artList[artList.length - 1].src : "";
    const durationSec = media && isFinite(media.duration) ? media.duration : 0;
    const positionSec = media && isFinite(media.currentTime) ? media.currentTime : 0;
    const isPlaying = media
      ? !media.paused && !media.ended
      : navigator.mediaSession?.playbackState === "playing";

    return {
      title,
      artist,
      album: (ms?.album || "").trim(),
      duration_sec: Math.round(durationSec * 100) / 100,
      position_sec: Math.round(positionSec * 1000) / 1000,
      is_playing: !!isPlaying,
      artwork_url: bestArt,
      source_app: "Spotify Web",
      origin: location.origin,
    };
  }

  async function pushState() {
    const payload = collectState();
    if (!payload) return;
    const sig = `${payload.title}|${payload.artist}|${payload.is_playing}|${Math.floor(payload.position_sec)}`;
    if (sig === lastSig && !payload.is_playing) return;
    lastSig = sig;
    try {
      await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      // App may not be running; fail silently without noise.
    }
  }

  setInterval(pushState, 750);
  document.addEventListener("visibilitychange", pushState);
  pushState();
})();
