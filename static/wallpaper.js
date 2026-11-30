const canvas = document.getElementById("stage");
const ctx = canvas.getContext("2d");
const $ = (id) => document.getElementById(id);

const isWallpaperQuery = new URLSearchParams(location.search).get("wallpaper") === "1";
document.title = isWallpaperQuery ? "SWS::WallpaperLayer" : "Spotify Wallpaper Sync — Preview";

let W = window.innerWidth;
let H = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);
let asciiDrops = [];

function resize() {
  const prevW = W || 1;
  const prevH = H || 1;
  W = window.innerWidth;
  H = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(W * dpr);
  canvas.height = Math.floor(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const dr of asciiDrops) {
    dr.x = (dr.x / prevW) * W;
    dr.y = (dr.y / prevH) * H;
  }
}
window.addEventListener("resize", resize);
resize();

// --- Live State ---
let ws = null;
let displayMode = "word"; // "word" | "line"
let lyricsData = { status: "idle", lines: [], words: [] };
let lyricsTrackId = "";
let lastLyricsPullAt = 0;
let trackState = { title: "", artist: "", is_playing: false, position_sec: 0, duration_sec: 0 };
let audioState = { bass: 0, mids: 0, highs: 0, energy: 0, tone: 0.5, beat: false, beat_strength: 0 };
let syncOffsetMs = 0;
let demoMode = false;
let wallpaperAttached = isWallpaperQuery;
let activeTheme = "monochrome"; // "monochrome" | "album_full" | "album_lyrics" | "album_cover"
let activeFont = "cormorant";  // "cormorant" | "playfair" | "sans" | "mono"
let activeEffect = "shooting_star"; // "shooting_star" | "constellation" | "beat_pulse" | "minimal_drift" | "ascii_matrix"
let showClock = false;
let showHud = true;
let starScale = 1.0;
let fpsSamples = 0;
let fpsLastTs = performance.now();
let currentFps = 60;
let lastThemeSetAt = 0;
let autoPauseFullscreen = true;
let pausedForFullscreen = false;
let rafId = null;
let albumPalette = {
  bg: "#06060a",
  fg: "#f0f0f5",
  lyrics: "#ffffff",
  accent: "#ffffff",
  rgb: [255, 255, 255],
};
let albumCoverCanvas = null;
let albumCoverTrackId = "";
let albumCoverLoading = "";
let lastFramePerf = performance.now();
let lastClockKey = "";
let lastUiSig = "";
let cachedWashKey = "";
let cachedWashGrad = null;
const domNpEq = $("npEq");
const domAsciiHud = $("asciiHud");
const domAsciiClock = $("asciiClock");

function loadAlbumCover(tid) {
  if (!tid || albumCoverTrackId === tid || albumCoverLoading === tid) return;
  albumCoverLoading = tid;
  const img = new Image();
  img.onload = () => {
    if (albumCoverLoading !== tid) return;
    const off = document.createElement("canvas");
    off.width = 480;
    off.height = 480;
    const octx = off.getContext("2d");
    const iw = img.naturalWidth || img.width || 480;
    const ih = img.naturalHeight || img.height || 480;
    const side = Math.min(iw, ih);
    const sx = (iw - side) * 0.5;
    const sy = (ih - side) * 0.5;
    octx.filter = "blur(14px) saturate(1.15)";
    octx.drawImage(img, sx, sy, side, side, -24, -24, 528, 528);
    octx.filter = "none";
    octx.fillStyle = "rgba(6, 6, 10, 0.56)";
    octx.fillRect(0, 0, 480, 480);
    albumCoverCanvas = off;
    albumCoverTrackId = tid;
    albumCoverLoading = "";
  };
  img.onerror = () => {
    if (albumCoverLoading === tid) albumCoverLoading = "";
  };
  img.src = `/api/thumbnail?t=${encodeURIComponent(tid)}&_=${Date.now()}`;
}

let anchorPos = 0;
let anchorWall = performance.now() / 1000;

// --- Pure Minimal Entities (ZERO particles, ZERO arcs) ---
let activeNodes = [];     // { id, text, x, y, pivotX, pivotY, arriveAt, expireAt }
let shootingStars = [];   // { x0, y0, x1, y1, startAt, arriveAt }
let pulseRings = [];      // { x, y, startAt, maxR }
let scheduledIds = new Set();
const ASCII_CHARS = [".", ":", "·", "∶", "✦", "+", "*"];
let lastPivot = { x: W * 0.5, y: H * 0.45 };
let lastArriveAt = -1;
let hasLastPivot = false;
let lastTrackId = "";
let lastClockPos = 0;

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window._tTimer);
  window._tTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function getFontSize() {
  return displayMode === "word"
    ? Math.max(48, Math.min(86, Math.round(W * 0.048)))
    : Math.max(26, Math.min(44, Math.round(W * 0.025)));
}

function pivotOffsetY() {
  return Math.round(getFontSize() * 0.68);
}

function pickCleanPosition(prevX, prevY) {
  const marginX = Math.max(150, W * 0.11);
  const marginY = Math.max(95, H * 0.10);
  const maxX = Math.max(marginX, W - marginX);
  const maxY = Math.max(marginY, H - Math.max(110, H * 0.13));
  const minSpread = 280;
  const maxSpread = Math.min(820, Math.max(W, H) * 0.62);

  let best = { x: W * 0.5, y: H * 0.48 };
  let bestScore = -1e9;

  for (let attempt = 0; attempt < 36; attempt++) {
    const x = marginX + Math.random() * Math.max(0, maxX - marginX);
    const y = marginY + Math.random() * Math.max(0, maxY - marginY);

    const distPrev = Math.hypot(x - prevX, y - prevY);
    let score = 0;
    if (distPrev >= minSpread && distPrev <= maxSpread) score += 150;
    else score -= Math.abs(distPrev - (minSpread + maxSpread) * 0.5) * 0.35;

    for (const n of activeNodes) {
      const d = Math.hypot(x - n.x, y - n.y);
      if (d < 210) score -= (210 - d) * 3.8;
    }

    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  return best;
}

function getCurrentSongTime() {
  const nowS = performance.now() / 1000;
  let t = anchorPos;
  if (trackState.is_playing) {
    t += Math.max(0, nowS - anchorWall);
  }
  return t + syncOffsetMs / 1000;
}

function resetVisualTimeline() {
  activeNodes = [];
  shootingStars = [];
  pulseRings = [];
  scheduledIds.clear();
  hasLastPivot = false;
  lastArriveAt = -1;
  lastClockPos = 0;
  lastPivot = { x: W * 0.5, y: H * 0.45 };
}

function scheduleUpcomingLyrics(songTime) {
  if (songTime < lastClockPos - 1.2) {
    resetVisualTimeline();
  }
  lastClockPos = songTime;

  const items = displayMode === "word" ? (lyricsData.words || []) : (lyricsData.lines || []);
  if (!items.length) return;

  const leadTime = 0.34;
  const pOff = pivotOffsetY();

  for (const item of items) {
    const id = displayMode === "word" ? item.id : `line-${item.idx}`;
    if (scheduledIds.has(id)) continue;

    if (item.start - leadTime <= songTime && item.start >= songTime - 1.2) {
      scheduledIds.add(id);
      const pos = pickCleanPosition(lastPivot.x, lastPivot.y + pOff);
      const pivotX = pos.x;
      const pivotY = pos.y - pOff;

      const arriveAt = Math.max(songTime + 0.08, item.start);
      let startAt = item.start - 0.28;
      if (hasLastPivot && lastArriveAt > 0) {
        startAt = Math.max(startAt, Math.min(arriveAt - 0.10, lastArriveAt + 0.01));
      } else {
        startAt = Math.min(startAt, songTime);
      }

      if (hasLastPivot) {
        shootingStars.push({
          x0: lastPivot.x,
          y0: lastPivot.y,
          x1: pivotX,
          y1: pivotY,
          startAt,
          arriveAt,
        });
      }
      pulseRings.push({
        x: pos.x,
        y: pos.y,
        startAt: arriveAt,
        maxR: (75 + (audioState.beat_strength || 0) * 55) * starScale,
      });

      activeNodes.push({
        id,
        text: item.text,
        x: pos.x,
        y: pos.y,
        pivotX,
        pivotY,
        arriveAt,
        expireAt: Math.max(item.end + 1.35, arriveAt + 1.85),
      });

      lastPivot = { x: pivotX, y: pivotY };
      lastArriveAt = arriveAt;
      hasLastPivot = true;
    }
  }
}

// Speed-ramp easing for crisp word settle; smooth cubic glide for shooting star
function easeOutExpo(t) {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function easeOutCubic(t) {
  return t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
}

// Pure tiny 4-point star at the head of the straight shooting star (zero shadowBlur for locked 60 FPS)
function drawStarPoint(x, y, radius, alpha, rgb = [255, 255, 255]) {
  const a = Math.max(0, Math.min(1, alpha));
  if (a <= 0.01) return;
  const drawDiamond = (r) => {
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.quadraticCurveTo(0, 0, 0, r);
    ctx.quadraticCurveTo(0, 0, -r, 0);
    ctx.quadraticCurveTo(0, 0, 0, -r);
    ctx.closePath();
    ctx.fill();
  };
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  ctx.globalAlpha = a * 0.24;
  drawDiamond(radius * 1.9);
  ctx.globalAlpha = a;
  drawDiamond(radius);
  ctx.restore();
}

function getThemeColors() {
  if (activeTheme === "album_cover") {
    return {
      bg: albumPalette.bg || "#06060a",
      rgb: albumPalette.rgb || [255, 255, 255],
      useGlow: true,
      useBgWash: false,
      useCover: true,
    };
  }
  if (activeTheme === "album_full") {
    return {
      bg: albumPalette.bg || "#06060a",
      rgb: albumPalette.rgb || [255, 255, 255],
      useGlow: true,
      useBgWash: true,
      useCover: false,
    };
  }
  if (activeTheme === "album_lyrics") {
    return {
      bg: "#000000",
      rgb: albumPalette.rgb || [255, 255, 255],
      useGlow: true,
      useBgWash: false,
      useCover: false,
    };
  }
  return {
    bg: "#000000",
    rgb: [255, 255, 255],
    useGlow: false,
    useBgWash: false,
    useCover: false,
  };
}

function getCanvasFont(fontSize) {
  if (activeFont === "playfair") return `italic 500 ${fontSize}px "Playfair Display", Georgia, serif`;
  if (activeFont === "sans") return `500 ${fontSize}px "Segoe UI Variable", "Segoe UI", system-ui, sans-serif`;
  if (activeFont === "mono") return `500 ${Math.round(fontSize * 0.88)}px "Cascadia Mono", Consolas, monospace`;
  return `italic 500 ${fontSize}px "Cormorant Garamond", "Playfair Display", Georgia, serif`;
}

function applyThemeUI() {
  const root = document.documentElement;
  const isAlbum = activeTheme !== "monochrome";
  const fg = isAlbum ? (albumPalette.fg || "#f0f0f5") : "#ffffff";
  const accent = isAlbum ? (albumPalette.accent || "#ffffff") : "#ffffff";
  root.style.setProperty("--theme-fg", fg);
  root.style.setProperty("--theme-accent", accent);

  const np = $("nowPlaying");
  if (np) {
    const isHex = /^#[0-9a-f]{6}$/i.test(accent);
    np.style.borderColor = (isAlbum && isHex) ? `${accent}44` : "rgba(255, 255, 255, 0.12)";
    np.style.color = fg;
  }
  const eqBars = $("npEq").children;
  for (const bar of eqBars) {
    bar.style.background = isAlbum ? accent : "#ffffff";
  }
  document.querySelectorAll("[data-theme]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === activeTheme);
  });
  document.querySelectorAll("[data-font]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.font === activeFont);
  });
  document.querySelectorAll("[data-effect]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.effect === activeEffect);
  });
  if ($("sdStarRange") && document.activeElement !== $("sdStarRange")) {
    $("sdStarRange").value = String(starScale);
    $("sdStarVal").textContent = `${starScale.toFixed(1)}x`;
  }
}

// --- 60 FPS Render Loop ---
function render() {
  if (pausedForFullscreen) {
    rafId = null;
    return;
  }

  const songTime = getCurrentSongTime();

  if (trackState.is_playing) {
    scheduleUpcomingLyrics(songTime);
  }

  const theme = getThemeColors();
  const [cr, cg, cb] = theme.rgb;

  // 1. Theme Background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);
  if (theme.useCover && albumCoverCanvas && albumCoverTrackId === (trackState.track_id || "")) {
    const scale = Math.max(W / albumCoverCanvas.width, H / albumCoverCanvas.height);
    const dw = albumCoverCanvas.width * scale;
    const dh = albumCoverCanvas.height * scale;
    ctx.drawImage(albumCoverCanvas, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
  } else if (theme.useBgWash || theme.useCover) {
    const washKey = `${W}x${H}:${cr},${cg},${cb}`;
    if (washKey !== cachedWashKey || !cachedWashGrad) {
      cachedWashKey = washKey;
      const g = ctx.createRadialGradient(W * 0.5, H * 0.48, 0, W * 0.5, H * 0.48, Math.max(W, H) * 0.65);
      g.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0.20)`);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      cachedWashGrad = g;
    }
    ctx.fillStyle = cachedWashGrad;
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Visual Effect Layer (Shooting Star / Constellation / Beat Pulse / Minimal Drift)
  const trailLifeSec = 1.35 * (0.7 + 0.3 * starScale);
  for (let i = shootingStars.length - 1; i >= 0; i--) {
    const st = shootingStars[i];
    const dur = Math.max(0.06, st.arriveAt - st.startAt);
    const p = (songTime - st.startAt) / dur;
    const afterSec = songTime - st.arriveAt;

    if (afterSec > trailLifeSec) {
      shootingStars.splice(i, 1);
      continue;
    }
    if (p < 0) continue;

    if (activeEffect === "shooting_star") {
      if (p <= 1.0) {
        const headP = easeOutCubic(Math.max(0, Math.min(1, p)));
        const tailP = easeOutCubic(Math.max(0, Math.min(1, p - 0.28))) * 0.42;
        const hx = st.x0 + (st.x1 - st.x0) * headP;
        const hy = st.y0 + (st.y1 - st.y0) * headP;
        const tx = st.x0 + (st.x1 - st.x0) * tailP;
        const ty = st.y0 + (st.y1 - st.y0) * tailP;

        ctx.save();
        ctx.lineCap = "round";
        const grad = ctx.createLinearGradient(tx, ty, hx, hy);
        grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        grad.addColorStop(0.65, `rgba(${cr}, ${cg}, ${cb}, 0.52)`);
        grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0.96)`);

        ctx.strokeStyle = grad;
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 3.8 * starScale;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        ctx.globalAlpha = 1.0;
        ctx.lineWidth = 1.5 * starScale;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.restore();

        drawStarPoint(hx, hy, 5.4 * starScale, 1.0, theme.rgb);
      } else {
        const decay = Math.pow(Math.max(0, 1 - afterSec / trailLifeSec), 1.65);
        const shrink = 0.42 + (1 - decay) * 0.54;
        const tx = st.x0 + (st.x1 - st.x0) * shrink;
        const ty = st.y0 + (st.y1 - st.y0) * shrink;

        ctx.save();
        ctx.lineCap = "round";
        const grad = ctx.createLinearGradient(tx, ty, st.x1, st.y1);
        grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        grad.addColorStop(0.65, `rgba(${cr}, ${cg}, ${cb}, ${0.52 * decay})`);
        grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, ${0.96 * decay})`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = (1.1 + 0.4 * decay) * starScale;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(st.x1, st.y1);
        ctx.stroke();
        ctx.restore();

        if (afterSec < 0.22) {
          drawStarPoint(st.x1, st.y1, 5.0 * starScale * (1 - afterSec / 0.22), 0.9 * (1 - afterSec / 0.22), theme.rgb);
        }
      }
    } else if (activeEffect === "constellation") {
      const prog = Math.min(1, p);
      const decay = p <= 1.0 ? 1 : Math.pow(Math.max(0, 1 - afterSec / (trailLifeSec * 1.35)), 1.4);
      const hx = st.x0 + (st.x1 - st.x0) * easeOutCubic(prog);
      const hy = st.y0 + (st.y1 - st.y0) * easeOutCubic(prog);
      ctx.save();
      ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${0.24 * decay})`;
      ctx.lineWidth = 1.0 * starScale;
      ctx.beginPath();
      ctx.moveTo(st.x0, st.y0);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${0.75 * decay})`;
      ctx.beginPath();
      ctx.arc(hx, hy, 2.4 * starScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const nowPerf = performance.now();
  const dtScale = Math.min(0.05, Math.max(0.001, (nowPerf - lastFramePerf) / 1000)) * 60;
  lastFramePerf = nowPerf;

  // ASCII Rain (5th visual effect)
  if (activeEffect === "ascii_matrix") {
    const targetDrops = 38;
    while (asciiDrops.length < targetDrops) {
      asciiDrops.push({
        x: Math.random() * W,
        y: Math.random() * H,
        speed: 0.45 + Math.random() * 1.15,
        ch: ASCII_CHARS[Math.floor(Math.random() * ASCII_CHARS.length)],
      });
    }
    const boost = 1 + (audioState.energy || 0) * 1.8;
    ctx.save();
    ctx.font = `500 ${Math.round(13 * Math.max(0.8, starScale))}px "Cascadia Mono", Consolas, monospace`;
    ctx.textAlign = "center";
    for (const dr of asciiDrops) {
      dr.y += dr.speed * boost * dtScale;
      if (dr.y > H + 20) {
        dr.y = -16;
        dr.x = Math.random() * W;
        dr.ch = ASCII_CHARS[Math.floor(Math.random() * ASCII_CHARS.length)];
      }
      ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${0.08 + (audioState.highs || 0) * 0.14})`;
      ctx.fillText(dr.ch, dr.x, dr.y);
    }
    ctx.restore();
  }

  // Beat Pulse Rings + Minimal Horizon Audio Waveform
  for (let i = pulseRings.length - 1; i >= 0; i--) {
    const pr = pulseRings[i];
    const age = songTime - pr.startAt;
    if (age > 0.9) {
      pulseRings.splice(i, 1);
      continue;
    }
    if (age >= 0 && activeEffect === "beat_pulse") {
      const t = age / 0.9;
      const r = 14 + pr.maxR * easeOutCubic(t);
      const a = (1 - t) * 0.42;
      ctx.save();
      ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${a})`;
      ctx.lineWidth = 1.4 * starScale;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (activeEffect === "beat_pulse" && trackState.is_playing) {
    const bars = 28;
    const span = Math.min(520, W * 0.36);
    const startX = (W - span) * 0.5;
    const baseY = H - 36;
    ctx.save();
    ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, 0.28)`;
    for (let b = 0; b < bars; b++) {
      const norm = b / (bars - 1);
      const band = norm < 0.33 ? audioState.bass : norm < 0.66 ? audioState.mids : audioState.highs;
      const wave = 0.55 + 0.45 * Math.sin(songTime * 6 + b * 0.7);
      const bh = Math.max(3, (4 + band * 26 * wave) * starScale);
      const bx = startX + norm * span;
      ctx.fillRect(bx, baseY - bh, 2.5, bh);
    }
    ctx.restore();
  }

  // 3. Smooth Fade-In & Fade-Out Editorial Typography
  const fontSize = getFontSize();
  const beatBreath = theme.useGlow ? (audioState.beat_strength || 0) * 0.035 : 0;
  for (let i = activeNodes.length - 1; i >= 0; i--) {
    const n = activeNodes[i];
    if (songTime < n.arriveAt) continue;

    const age = songTime - n.arriveAt;
    const rem = n.expireAt - songTime;
    if (rem <= 0) {
      activeNodes.splice(i, 1);
      continue;
    }

    const fadeIn = easeOutCubic(Math.min(1, age / 0.22));
    const fadeOut = Math.pow(Math.min(1, rem / 0.75), 1.4);
    const alpha = fadeIn * fadeOut;
    const scale = 0.92 + 0.08 * fadeIn + beatBreath;
    const driftY = activeEffect === "minimal_drift" ? -age * 14 : 0;
    const offsetY = (1 - fadeIn) * 8 + driftY;

    ctx.save();
    ctx.translate(n.x, n.y + offsetY);
    ctx.scale(scale, scale);
    ctx.font = getCanvasFont(fontSize);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (theme.useGlow) {
      ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha * 0.18})`;
      ctx.fillText(n.text, 0, 1.5);
    }
    ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
    ctx.fillText(n.text, 0, 0);
    ctx.restore();
  }

  // Mini EQ bars in Now Playing badge + ASCII Clock & Telemetry HUD
  if (domNpEq && domNpEq.children.length === 3) {
    const eqBars = domNpEq.children;
    eqBars[0].style.height = `${Math.max(4, Math.round(4 + audioState.bass * 10))}px`;
    eqBars[1].style.height = `${Math.max(4, Math.round(4 + audioState.mids * 10))}px`;
    eqBars[2].style.height = `${Math.max(4, Math.round(4 + audioState.highs * 10))}px`;
  }

  fpsSamples++;
  if (nowPerf - fpsLastTs >= 500) {
    currentFps = Math.round((fpsSamples * 1000) / (nowPerf - fpsLastTs));
    fpsSamples = 0;
    fpsLastTs = nowPerf;
  }

  const fmtTime = (sec) => {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };
  if (domAsciiHud) {
    domAsciiHud.classList.toggle("hidden", !showHud);
    if (showHud) {
      const b = (audioState.bass || 0).toFixed(2);
      const m = (audioState.mids || 0).toFixed(2);
      const h = (audioState.highs || 0).toFixed(2);
      domAsciiHud.textContent = `[${fmtTime(songTime)}/${fmtTime(trackState.duration_sec)}] [B:${b} M:${m} H:${h}] [${currentFps}fps]`;
    }
  }
  if (domAsciiClock) {
    domAsciiClock.classList.toggle("hidden", !showClock);
    if (showClock) {
      const dt = new Date();
      const clockKey = `${dt.getHours()}:${dt.getMinutes()}:${dt.getDate()}`;
      if (clockKey !== lastClockKey) {
        lastClockKey = clockKey;
        const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
        const hh = String(dt.getHours()).padStart(2, "0");
        const mm = String(dt.getMinutes()).padStart(2, "0");
        domAsciiClock.textContent = `${hh}:${mm} · ${days[dt.getDay()]} ${dt.getDate()}`;
      }
    }
  }

  rafId = requestAnimationFrame(render);
}
rafId = requestAnimationFrame(render);

// --- WebSocket Connection ---
function connectWS() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${proto}//${location.host}/ws`);
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === "lyrics") {
      lyricsData = msg.data || { status: "idle", lines: [], words: [] };
      lyricsTrackId = msg.track_id || "";
      resetVisualTimeline();
    } else if (msg.type === "desktop_mouse") {
      const dm = msg.data || {};
      const scale = window.devicePixelRatio || 1;
      const cx = dm.x / scale;
      const cy = dm.y / scale;
      const arrowBtn = $("asciiArrowBtn");
      const overArrow = cx >= W - 72 && Math.abs(cy - H * 0.5) <= 72;
      if (arrowBtn) arrowBtn.classList.toggle("hover-active", overArrow);

      if (dm.clicked) {
        if (overArrow) {
          toggleSettingsDrawer();
          return;
        }
        const el = document.elementFromPoint(cx, cy);
        if (el) {
          if (el.id === "sdStarRange") {
            const rect = el.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (cx - rect.left) / Math.max(1, rect.width)));
            const val = (0.5 + ratio * 2.0).toFixed(1);
            el.value = val;
            el.oninput({ target: el });
          } else {
            const target = el.closest("#asciiArrowBtn, #settingsDrawer button, #settingsDrawer label, #controlDock button");
            if (target) {
              target.click();
            } else if ($("settingsDrawer").classList.contains("open") && !el.closest("#settingsDrawer")) {
              toggleSettingsDrawer(false);
            }
          }
        }
      }
    } else if (msg.type === "open_settings") {
      toggleSettingsDrawer(true);
    } else if (msg.type === "tick") {
      const d = msg.data;
      audioState = d.audio || audioState;
      const prevOffsetMs = syncOffsetMs;
      const tickOffsetMs = d.sync_offset_ms || 0;
      if (performance.now() - lastThemeSetAt > 600) {
        syncOffsetMs = tickOffsetMs;
      }
      if (syncOffsetMs !== prevOffsetMs && lastTrackId === (d.track?.track_id || "")) {
        resetVisualTimeline();
      }
      demoMode = !!d.demo_mode;
      wallpaperAttached = !!d.wallpaper_attached;
      const syncLocal = performance.now() - lastThemeSetAt > 600;
      if (d.theme && d.theme !== activeTheme && syncLocal) {
        activeTheme = d.theme;
      }
      if (d.font_family && d.font_family !== activeFont && syncLocal) {
        activeFont = d.font_family;
      }
      if (d.effect_style && d.effect_style !== activeEffect && syncLocal) {
        activeEffect = d.effect_style;
      }
      if (typeof d.star_scale === "number" && d.star_scale !== starScale && syncLocal) {
        starScale = d.star_scale;
      }
      if (d.display_mode && d.display_mode !== displayMode && syncLocal) {
        displayMode = d.display_mode;
        $("modeWordBtn").classList.toggle("active", displayMode === "word");
        $("modeLineBtn").classList.toggle("active", displayMode === "line");
        $("sdWordBtn").classList.toggle("active", displayMode === "word");
        $("sdLineBtn").classList.toggle("active", displayMode === "line");
        resetVisualTimeline();
      }
      if (typeof d.run_on_startup === "boolean" && $("sdStartup") && syncLocal) {
        $("sdStartup").checked = d.run_on_startup;
      }
      if (typeof d.exclusive_wallpaper_mode === "boolean" && $("sdExclusive") && syncLocal) {
        $("sdExclusive").checked = d.exclusive_wallpaper_mode;
      }
      if (typeof d.show_clock === "boolean" && syncLocal) {
        showClock = d.show_clock;
        if ($("sdClock")) $("sdClock").checked = showClock;
      }
      if (typeof d.show_hud === "boolean" && syncLocal) {
        showHud = d.show_hud;
        if ($("sdHud")) $("sdHud").checked = showHud;
      }
      if (typeof d.auto_pause_fullscreen === "boolean" && syncLocal) {
        autoPauseFullscreen = d.auto_pause_fullscreen;
        if ($("sdAutoPause")) $("sdAutoPause").checked = autoPauseFullscreen;
      }
      pausedForFullscreen = !!d.paused_for_fullscreen;
      if (!pausedForFullscreen && rafId === null) {
        rafId = requestAnimationFrame(render);
      }

      const tr = d.track || {};
      if (tr.palette) {
        albumPalette = tr.palette;
      }
      if (tr.has_thumbnail && tr.track_id) {
        loadAlbumCover(tr.track_id);
      }
      const uiSig = `${activeTheme}|${activeFont}|${activeEffect}|${starScale}|${albumPalette.bg}|${albumPalette.fg}|${albumPalette.accent}`;
      if (uiSig !== lastUiSig) {
        lastUiSig = uiSig;
        applyThemeUI();
      }
      const trackChanged = tr.track_id !== lastTrackId;
      if (trackChanged) {
        lastTrackId = tr.track_id || "";
        albumCoverLoading = "";
        if (!tr.has_thumbnail) {
          albumCoverCanvas = null;
          albumCoverTrackId = "";
        }
        resetVisualTimeline();
      }

      if (
        (d.lyrics_status === "synced" || d.lyrics_status === "estimated") &&
        d.lyrics_track_id &&
        d.lyrics_track_id !== lyricsTrackId &&
        performance.now() - lastLyricsPullAt > 800
      ) {
        lastLyricsPullAt = performance.now();
        sendWS({ action: "get_lyrics" });
      }

      const prevPlaying = trackState.is_playing;
      trackState = tr;

      const curEst = getCurrentSongTime() - syncOffsetMs / 1000;
      const diff = (tr.position_sec || 0) - curEst;
      if (
        trackChanged ||
        !tr.is_playing ||
        (tr.is_playing && !prevPlaying) ||
        Math.abs(diff) > 0.15
      ) {
        anchorPos = tr.position_sec || 0;
        anchorWall = performance.now() / 1000;
      } else if (Math.abs(diff) > 0.03) {
        anchorPos += diff * 0.25;
      }

      $("npTitle").textContent = tr.title || "Waiting for Spotify...";
      $("npArtist").textContent = tr.artist || "Play any track on Spotify or click Try Demo";
      const badge = $("npBadge");
      if (demoMode) {
        badge.textContent = "DEMO";
        badge.className = "np-badge demo";
      } else if (d.lyrics_status === "synced") {
        badge.textContent = "SYNCED";
        badge.className = "np-badge synced";
      } else if (d.lyrics_status === "estimated") {
        badge.textContent = "ESTIMATED";
        badge.className = "np-badge";
      } else if (d.lyrics_status === "loading") {
        badge.textContent = "FETCHING";
        badge.className = "np-badge";
      } else if (d.lyrics_status === "not_found") {
        badge.textContent = "NO LYRICS";
        badge.className = "np-badge";
      } else if (d.lyrics_status === "error") {
        badge.textContent = "RETRYING";
        badge.className = "np-badge";
      } else {
        badge.textContent = tr.is_playing ? "PLAYING" : "IDLE";
        badge.className = "np-badge";
      }

      const offsetLabel = `${syncOffsetMs >= 0 ? "+" : ""}${syncOffsetMs}ms`;
      $("offsetVal").textContent = offsetLabel;
      $("sdOffsetVal").textContent = offsetLabel;
      $("demoBtn").classList.toggle("active", demoMode);
      $("demoBtn").textContent = demoMode ? "⏹ Stop Demo" : "▶ Try Demo";
      $("sdDemoBtn").classList.toggle("active", demoMode);
      $("sdDemoBtn").textContent = demoMode ? "⏹ Stop Demo" : "▶ Try Demo";
      $("wallpaperBtn").textContent = wallpaperAttached ? "↩ Detach Wallpaper" : "🖥️ Set as Live Wallpaper";
      $("sdWallpaperBtn").textContent = wallpaperAttached ? "↩ Detach" : "🖥️ Set Wallpaper";
    }
  };
  ws.onclose = () => setTimeout(connectWS, 1500);
}
connectWS();

// --- Controls & Auto-Hide Dock ---
function sendWS(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

function setDisplayMode(mode) {
  displayMode = mode;
  lastThemeSetAt = performance.now();
  $("modeWordBtn").classList.toggle("active", mode === "word");
  $("modeLineBtn").classList.toggle("active", mode === "line");
  $("sdWordBtn").classList.toggle("active", mode === "word");
  $("sdLineBtn").classList.toggle("active", mode === "line");
  resetVisualTimeline();
  sendWS({ action: "set_display_mode", display_mode: mode });
  showToast(mode === "word" ? "Word-by-Word Mode" : "Phrase Mode");
}

$("modeWordBtn").onclick = () => setDisplayMode("word");
$("modeLineBtn").onclick = () => setDisplayMode("line");
$("sdWordBtn").onclick = () => setDisplayMode("word");
$("sdLineBtn").onclick = () => setDisplayMode("line");

function nudgeOffset(deltaMs) {
  syncOffsetMs += deltaMs;
  lastThemeSetAt = performance.now();
  const label = `${syncOffsetMs >= 0 ? "+" : ""}${syncOffsetMs}ms`;
  $("offsetVal").textContent = label;
  $("sdOffsetVal").textContent = label;
  resetVisualTimeline();
  sendWS({ action: "set_offset", offset_ms: syncOffsetMs });
  showToast(`Sync offset: ${label}`);
}

$("offsetMinusBtn").onclick = () => nudgeOffset(-100);
$("offsetPlusBtn").onclick = () => nudgeOffset(100);
$("sdOffsetMinus").onclick = () => nudgeOffset(-100);
$("sdOffsetPlus").onclick = () => nudgeOffset(100);

$("demoBtn").onclick = () => sendWS({ action: "toggle_demo", enabled: !demoMode });
$("sdDemoBtn").onclick = () => sendWS({ action: "toggle_demo", enabled: !demoMode });

async function toggleWallpaperAttach(forceAction) {
  const shouldDetach = forceAction === "detach" || (forceAction !== "attach" && wallpaperAttached);
  try {
    if (shouldDetach) {
      const res = await fetch("/api/wallpaper/detach", { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast("Desktop wallpaper restored!");
    } else {
      showToast("Attaching behind Windows desktop icons...");
      const res = await fetch("/api/wallpaper/attach", { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.ok) {
        $("controlDock").classList.add("hidden");
        resize();
        setTimeout(resize, 160);
        showToast("Attached as Live Desktop Wallpaper!");
      } else {
        showToast("Could not attach: " + (data.error || "Unknown error"));
      }
    }
  } catch (err) {
    showToast("Wallpaper action failed: " + (err.message || "Disconnected"));
  }
}

$("wallpaperBtn").onclick = toggleWallpaperAttach;
$("sdWallpaperBtn").onclick = toggleWallpaperAttach;

// Dotted ASCII Arrow Handle & Settings Drawer
function toggleSettingsDrawer(force) {
  const drawer = $("settingsDrawer");
  const btn = $("asciiArrowBtn");
  const open = typeof force === "boolean" ? force : !drawer.classList.contains("open");
  drawer.classList.toggle("open", open);
  btn.classList.toggle("active", open);
}

$("asciiArrowBtn").onclick = () => toggleSettingsDrawer();
$("sdCloseBtn").onclick = () => toggleSettingsDrawer(false);
canvas.addEventListener("click", () => toggleSettingsDrawer(false));

document.querySelectorAll("[data-theme]").forEach((btn) => {
  btn.onclick = () => {
    activeTheme = btn.dataset.theme;
    lastThemeSetAt = performance.now();
    applyThemeUI();
    sendWS({ action: "set_theme", theme: activeTheme });
    showToast(`Theme: ${btn.textContent}`);
  };
});

document.querySelectorAll("[data-font]").forEach((btn) => {
  btn.onclick = () => {
    activeFont = btn.dataset.font;
    lastThemeSetAt = performance.now();
    applyThemeUI();
    sendWS({ action: "set_font", font_family: activeFont });
    showToast(`Font: ${btn.textContent}`);
  };
});

document.querySelectorAll("[data-effect]").forEach((btn) => {
  btn.onclick = () => {
    activeEffect = btn.dataset.effect;
    lastThemeSetAt = performance.now();
    applyThemeUI();
    sendWS({ action: "set_effect", effect_style: activeEffect });
    showToast(`Effect: ${btn.textContent}`);
  };
});

if ($("sdRefetchBtn")) {
  $("sdRefetchBtn").onclick = () => {
    sendWS({ action: "refetch_lyrics" });
    showToast("Refreshing lyrics from LRCLIB...");
  };
}

$("sdStarRange").oninput = (e) => {
  starScale = parseFloat(e.target.value) || 1.0;
  lastThemeSetAt = performance.now();
  $("sdStarVal").textContent = `${starScale.toFixed(1)}x`;
  sendWS({ action: "set_star_scale", star_scale: starScale });
};

if ($("sdClock")) {
  $("sdClock").onchange = (e) => {
    showClock = e.target.checked;
    lastThemeSetAt = performance.now();
    sendWS({ action: "set_clock", enabled: showClock });
  };
}

if ($("sdHud")) {
  $("sdHud").onchange = (e) => {
    showHud = e.target.checked;
    lastThemeSetAt = performance.now();
    sendWS({ action: "set_hud", enabled: showHud });
  };
}

if ($("sdStartup")) {
  $("sdStartup").onchange = (e) => {
    lastThemeSetAt = performance.now();
    sendWS({ action: "set_startup", enabled: e.target.checked });
    showToast(e.target.checked ? "Added to Windows startup" : "Removed from Windows startup");
  };
}

if ($("sdExclusive")) {
  $("sdExclusive").onchange = (e) => {
    lastThemeSetAt = performance.now();
    sendWS({ action: "set_exclusive", enabled: e.target.checked });
    showToast(e.target.checked ? "Exclusive Mode ON (stopping other wallpapers)" : "Exclusive Mode OFF");
  };
}

if ($("sdAutoPause")) {
  $("sdAutoPause").onchange = (e) => {
    autoPauseFullscreen = e.target.checked;
    sendWS({ action: "set_auto_pause", enabled: autoPauseFullscreen });
    showToast(autoPauseFullscreen ? "Fullscreen auto-pause ON" : "Fullscreen auto-pause OFF");
  };
}

let hideTimer = null;
function revealDock() {
  if (isWallpaperQuery) return;
  $("controlDock").classList.remove("hidden");
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => $("controlDock").classList.add("hidden"), 3800);
}
window.addEventListener("mousemove", revealDock);
function toggleCmdPalette(force) {
  const pal = $("cmdPalette");
  if (!pal) return;
  const open = typeof force === "boolean" ? force : pal.classList.contains("hidden");
  pal.classList.toggle("hidden", !open);
  if (open && $("cmdInput")) {
    $("cmdInput").value = "";
    $("cmdInput").focus();
  }
}

function runPaletteCommand(raw) {
  const parts = raw.trim().toLowerCase().split(/\s+/);
  const cmd = parts[0];
  const arg = parts[1];
  if (!cmd) return;
  const themes = ["monochrome", "album_full", "album_lyrics", "album_cover"];
  const effects = ["shooting_star", "constellation", "beat_pulse", "minimal_drift", "ascii_matrix"];
  const fonts = ["cormorant", "playfair", "sans", "mono"];
  if (cmd === "theme") {
    const next = themes.includes(arg) ? arg : themes[(themes.indexOf(activeTheme) + 1) % themes.length];
    activeTheme = next; lastThemeSetAt = performance.now(); applyThemeUI();
    sendWS({ action: "set_theme", theme: next }); showToast(`Theme: ${next}`);
  } else if (cmd === "effect") {
    const next = effects.includes(arg) ? arg : effects[(effects.indexOf(activeEffect) + 1) % effects.length];
    activeEffect = next; lastThemeSetAt = performance.now(); applyThemeUI();
    sendWS({ action: "set_effect", effect_style: next }); showToast(`Effect: ${next}`);
  } else if (cmd === "font") {
    const next = fonts.includes(arg) ? arg : fonts[(fonts.indexOf(activeFont) + 1) % fonts.length];
    activeFont = next; lastThemeSetAt = performance.now(); applyThemeUI();
    sendWS({ action: "set_font", font_family: next }); showToast(`Font: ${next}`);
  } else if (cmd === "mode") {
    setDisplayMode(["word", "line"].includes(arg) ? arg : (displayMode === "word" ? "line" : "word"));
  } else if (cmd === "offset" && arg !== undefined && !isNaN(parseInt(arg, 10))) {
    const nextOff = parseInt(arg, 10);
    nudgeOffset(nextOff - syncOffsetMs);
  } else if (cmd === "clock") {
    showClock = !showClock; lastThemeSetAt = performance.now();
    if ($("sdClock")) $("sdClock").checked = showClock;
    sendWS({ action: "set_clock", enabled: showClock });
    showToast(showClock ? "Desktop clock ON" : "Desktop clock OFF");
  } else if (cmd === "hud") {
    showHud = !showHud; lastThemeSetAt = performance.now();
    if ($("sdHud")) $("sdHud").checked = showHud;
    sendWS({ action: "set_hud", enabled: showHud });
    showToast(showHud ? "Telemetry HUD ON" : "Telemetry HUD OFF");
  } else if (cmd === "demo") {
    sendWS({ action: "toggle_demo", enabled: !demoMode });
  } else if (cmd === "refetch") {
    sendWS({ action: "refetch_lyrics" }); showToast("Refreshing lyrics...");
  } else if (cmd === "wallpaper" || cmd === "attach") {
    toggleWallpaperAttach("attach");
  } else if (cmd === "detach") {
    toggleWallpaperAttach("detach");
  } else {
    showToast(`Unknown command: ${cmd}`);
  }
}

if ($("cmdInput")) {
  $("cmdInput").addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (e.key === "Enter") {
      runPaletteCommand(e.target.value);
      toggleCmdPalette(false);
    } else if (e.key === "Escape" || (e.ctrlKey && k === "k")) {
      e.preventDefault();
      toggleCmdPalette(false);
    }
    e.stopPropagation();
  });
}

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  const palOpen = $("cmdPalette") && !$("cmdPalette").classList.contains("hidden");
  if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !palOpen) {
    e.preventDefault();
    toggleCmdPalette(true);
    return;
  }
  if (e.ctrlKey && !e.altKey && !e.metaKey && k === "k") {
    e.preventDefault();
    toggleCmdPalette();
    return;
  }
  if (document.activeElement === $("cmdInput") || palOpen) {
    if (e.key === "Escape") toggleCmdPalette(false);
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  if (k === "h" && !isWallpaperQuery) {
    clearTimeout(hideTimer);
    $("controlDock").classList.toggle("hidden");
  } else if (k === "t") {
    const order = ["monochrome", "album_full", "album_lyrics", "album_cover"];
    activeTheme = order[(order.indexOf(activeTheme) + 1) % order.length];
    lastThemeSetAt = performance.now(); applyThemeUI();
    sendWS({ action: "set_theme", theme: activeTheme });
    showToast(`Theme: ${activeTheme}`);
  } else if (k === "e") {
    const order = ["shooting_star", "constellation", "beat_pulse", "minimal_drift", "ascii_matrix"];
    activeEffect = order[(order.indexOf(activeEffect) + 1) % order.length];
    lastThemeSetAt = performance.now(); applyThemeUI();
    sendWS({ action: "set_effect", effect_style: activeEffect });
    showToast(`Effect: ${activeEffect}`);
  } else if (k === "m") {
    setDisplayMode(displayMode === "word" ? "line" : "word");
  } else if (k === "c") {
    showClock = !showClock; lastThemeSetAt = performance.now();
    if ($("sdClock")) $("sdClock").checked = showClock;
    sendWS({ action: "set_clock", enabled: showClock });
    showToast(showClock ? "Desktop clock ON" : "Desktop clock OFF");
  } else if (e.key === "[") {
    nudgeOffset(-50);
  } else if (e.key === "]") {
    nudgeOffset(50);
  } else if (e.key === " ") {
    e.preventDefault();
    sendWS({ action: "toggle_demo", enabled: !demoMode });
  } else if (e.key === "Escape") {
    toggleSettingsDrawer(false);
    toggleCmdPalette(false);
  }
});
if (isWallpaperQuery) {
  $("controlDock").classList.add("hidden");
} else {
  revealDock();
}
