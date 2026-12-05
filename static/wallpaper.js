const canvas = document.getElementById("stage");
const ctx = canvas.getContext("2d");
const $ = (id) => document.getElementById(id);

const isWallpaperQuery = new URLSearchParams(location.search).get("wallpaper") === "1";
document.title = isWallpaperQuery ? "SWS::WallpaperLayer" : "Spotify Wallpaper Sync — Preview";
if (window.__swsAndroidBridgeInstalled) document.body.classList.add("android-host");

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
let chatSignature = "";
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
const visualOptions = { edge: "off", art: "off", text_animation: "fade", visualizer: false, camera: false, gta_transition: false, emoji: "off", screen_layout: "span" };
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let monitorLayout = null;
let cameraX = 0;
let cameraY = 0;
let gtaTransitionUntil = 0;
let gtaTransitionStart = 0;
let albumArt = null;
let albumCoverCanvas = null;
let albumCoverTrackId = "";
let albumCoverLoading = "";
let albumCoverFailedAt = 0;
let lastFramePerf = performance.now();
let lastClockKey = "";
let lastUiSig = "";
let lastVisualUiSig = "";
let lastStatusUiSig = "";
let cachedWashKey = "";
let cachedWashGrad = null;
let cachedEdgeKey = "";
let cachedEdgeGrads = null;
const domNpEq = $("npEq");
const domAsciiHud = $("asciiHud");
const domAsciiClock = $("asciiClock");

function loadAlbumCover(tid) {
  if (!tid || albumCoverTrackId === tid || albumCoverLoading === tid) return;
  if (albumCoverFailedAt && performance.now() - albumCoverFailedAt < 4000) return;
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
    albumArt = img;
    albumCoverCanvas = off;
    albumCoverTrackId = tid;
    albumCoverLoading = "";
    albumCoverFailedAt = 0;
    const npCover = $("npCover");
    if (npCover && trackState.track_id === tid) {
      npCover.src = img.src;
      npCover.hidden = false;
    }
  };
  img.onerror = () => {
    if (albumCoverLoading === tid) {
      albumCoverLoading = "";
      albumCoverFailedAt = performance.now();
    }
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

function getFontSize(viewW = W, viewH = H) {
  const ref = Math.min(viewW, viewH * 1.65);
  return displayMode === "word"
    ? Math.max(38, Math.min(86, Math.round(ref * 0.048)))
    : Math.max(22, Math.min(44, Math.round(ref * 0.025)));
}

function pivotOffsetY(viewW = W, viewH = H) {
  return Math.round(getFontSize(viewW, viewH) * 0.68);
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
  return { x: best.x, y: best.y, nx: best.x / Math.max(1, W), ny: best.y / Math.max(1, H) };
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
  chatSignature = "";
  activeNodes = [];
  shootingStars = [];
  pulseRings = [];
  scheduledIds.clear();
  hasLastPivot = false;
  lastArriveAt = -1;
  lastClockPos = 0;
  lastPivot = { x: W * 0.5, y: H * 0.45, nx: 0.5, ny: 0.45 };
}

function scheduleUpcomingLyrics(songTime) {
  if (songTime < lastClockPos - 1.2) {
    resetVisualTimeline();
  }
  lastClockPos = songTime;

  const items = displayMode === "word" ? (lyricsData.words || []) : (lyricsData.lines || []);
  if (!items.length) return;

  const pOff = pivotOffsetY();

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const previous = items[index - 1];
    // Tightly sync shooting star flight to arrive right as the lyric begins.
    const gap = previous ? Math.max(0.24, item.start - previous.start) : 0.30;
    const leadTime = Math.max(0.24, Math.min(0.85, gap * 0.85));
    const id = displayMode === "word" ? item.id : `line-${item.idx}`;
    if (scheduledIds.has(id)) continue;

    const itemEnd = Math.max(item.start, item.end || item.start);
    if (item.start - leadTime <= songTime && itemEnd >= songTime - 0.35) {
      scheduledIds.add(id);
      const pos = pickCleanPosition(lastPivot.x, lastPivot.y + pOff);
      const pivotX = pos.x;
      const pivotY = pos.y - pOff;

      const arriveAt = item.start >= songTime - 0.05
        ? item.start
        : Math.min(Math.max(songTime + 0.04, item.start), Math.max(songTime + 0.04, itemEnd - 0.1));
      let startAt = item.start - leadTime;
      if (hasLastPivot && lastArriveAt > 0) {
        startAt = Math.max(startAt, Math.min(arriveAt - 0.14, lastArriveAt));
      }
      startAt = Math.min(startAt, arriveAt - 0.14);

      const prevNx = lastPivot.nx !== undefined ? lastPivot.nx : lastPivot.x / Math.max(1, W);
      const prevNy = lastPivot.ny !== undefined ? lastPivot.ny : lastPivot.y / Math.max(1, H);
      if (hasLastPivot) {
        shootingStars.push({
          x0: lastPivot.x,
          y0: lastPivot.y,
          x1: pivotX,
          y1: pivotY,
          nx0: prevNx,
          ny0: prevNy,
          nx1: pos.nx,
          ny1: pos.ny,
          startAt,
          arriveAt,
        });
      }
      pulseRings.push({
        x: pos.x,
        y: pos.y,
        nx: pos.nx,
        ny: pos.ny,
        startAt: arriveAt,
        maxR: (75 + (audioState.beat_strength || 0) * 55) * starScale,
      });

      activeNodes.push({
        id,
        text: item.text,
        x: pos.x,
        y: pos.y,
        nx: pos.nx,
        ny: pos.ny,
        pivotX,
        pivotY,
        arriveAt,
        wordEnd: item.end,
        expireAt: Math.max(item.end + 1.35, arriveAt + 1.85),
      });

      lastPivot = { x: pivotX, y: pivotY, nx: pos.nx, ny: pos.ny };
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
  const chatFontMap = {
    playfair: '"Playfair Display", Georgia, serif',
    sans: '"Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
    mono: '"Cascadia Mono", Consolas, monospace',
    cormorant: '"Cormorant Garamond", "Playfair Display", Georgia, serif',
  };
  root.style.setProperty("--theme-fg", fg);
  root.style.setProperty("--theme-accent", accent);
  root.style.setProperty("--theme-chat-font", chatFontMap[activeFont] || chatFontMap.cormorant);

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

const EMOJI_WORDS = {
  love: "♥️", heart: "♥️", hearts: "♥️", home: "🏠", house: "🏠", icecream: "🍦", ice: "🍦",
  star: "⭐", stars: "⭐", moon: "🌙", sun: "☀️", fire: "🔥", burn: "🔥", rain: "🌧️",
  flower: "🌸", flowers: "🌸", dream: "💭", dreams: "💭", music: "🎵", sing: "🎵", song: "🎵",
  dancing: "💃", dance: "💃", night: "🌌", sky: "✨", light: "✨", lights: "✨", dark: "🌑",
  eyes: "👀", tears: "💧", cry: "💧", time: "⏳", clock: "⏳", baby: "💫", kiss: "💋",
  world: "🌍", angel: "😇", devil: "😈", gold: "✨", ocean: "🌊", sea: "🌊", fly: "🕊️",
  cold: "❄️", snow: "❄️", hot: "🔥", party: "🪩", broken: "💔", smile: "😊", soul: "✨"
};

function emojiForText(text) {
  const words = text.toLowerCase().match(/[a-z]+/g) || [];
  for (const word of words) {
    if (EMOJI_WORDS[word]) return EMOJI_WORDS[word];
    for (const [stem, ico] of Object.entries(EMOJI_WORDS)) {
      if (stem.length >= 4 && word.startsWith(stem)) return ico;
    }
  }
  return "";
}

const emojiSpriteCache = new Map();
function getEmojiSprite(emoji, mono = false) {
  if (!emoji) return null;
  const key = `${emoji}:${mono ? "m" : "c"}`;
  if (emojiSpriteCache.has(key)) return emojiSpriteCache.get(key);
  const off = document.createElement("canvas");
  off.width = 72;
  off.height = 72;
  const octx = off.getContext("2d");
  if (mono) octx.filter = "grayscale(1)";
  octx.font = '44px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  octx.textAlign = "center";
  octx.textBaseline = "middle";
  octx.fillText(emoji, 36, 38);
  octx.filter = "none";
  emojiSpriteCache.set(key, off);
  return off;
}

function drawEdgeLighting(time, rgb) {
  if (visualOptions.edge === "off") return;
  const width = Math.max(12, Math.min(W, H) * 0.08);
  const color = visualOptions.edge === "rgb" ? `hsl(${Math.floor((time * 30) % 360)} 90% 60%)` : `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  const edgeKey = `${W}x${H}:${color}`;
  if (edgeKey !== cachedEdgeKey || !cachedEdgeGrads) {
    cachedEdgeKey = edgeKey;
    cachedEdgeGrads = [
      [0, 0, width, 0, 0, 0, width, H],
      [W, 0, W - width, 0, W - width, 0, width, H],
      [0, 0, 0, width, 0, 0, W, width],
      [0, H, 0, H - width, 0, H - width, W, width],
    ].map(([x0, y0, x1, y1, x, y, w, h]) => {
      const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, "transparent");
      return { gradient, x, y, w, h };
    });
  }
  ctx.save();
  ctx.globalAlpha = 0.25 + Math.min(0.35, (audioState.energy || 0) * 0.35);
  for (const item of cachedEdgeGrads) {
    ctx.fillStyle = item.gradient;
    ctx.fillRect(item.x, item.y, item.w, item.h);
  }
  ctx.restore();
}

function monitorViews() {
  const layout = monitorLayout;
  if (!isWallpaperQuery || !layout || !layout.width || !layout.height || !Array.isArray(layout.monitors) || layout.monitors.length < 2) return [{ x: 0, y: 0, width: W, height: H, primary: true }];
  return layout.monitors.map(m => ({ x: m.x * W / layout.width, y: m.y * H / layout.height, width: m.width * W / layout.width, height: m.height * H / layout.height, primary: !!m.primary }));
}

function primaryView() {
  const views = monitorViews();
  return views.find(v => v.primary) || views[0];
}

let lastHudBoundsKey = "";
function syncPrimaryHudLayout() {
  const views = monitorViews();
  const multi = views.length > 1 && isWallpaperQuery;
  const pv = primaryView();
  const key = multi ? `${Math.round(pv.x)},${Math.round(pv.y)},${Math.round(pv.width)},${Math.round(pv.height)}` : "single";
  if (key === lastHudBoundsKey) return;
  lastHudBoundsKey = key;
  const arrowBtn = $("asciiArrowBtn");
  const drawer = $("settingsDrawer");
  const np = $("nowPlaying");
  const hud = $("asciiHud");
  const clk = $("asciiClock");
  if (!multi) {
    [arrowBtn, drawer, np, hud, clk].forEach(el => {
      if (!el) return;
      el.style.left = "";
      el.style.right = "";
      el.style.top = "";
      el.style.bottom = "";
    });
    return;
  }
  const pad = 28;
  const rightEdge = Math.max(0, W - (pv.x + pv.width));
  const bottomEdge = Math.max(0, H - (pv.y + pv.height));
  if (arrowBtn) {
    arrowBtn.style.right = `${Math.round(rightEdge + 6)}px`;
    arrowBtn.style.top = `${Math.round(pv.y + pv.height * 0.5)}px`;
  }
  if (drawer) {
    drawer.style.right = `${Math.round(rightEdge + 26)}px`;
    drawer.style.top = `${Math.round(pv.y + pv.height * 0.5)}px`;
  }
  if (np) {
    np.style.left = `${Math.round(pv.x + pad)}px`;
    np.style.top = `${Math.round(pv.y + pad)}px`;
  }
  if (hud) {
    hud.style.right = `${Math.round(rightEdge + pad)}px`;
    hud.style.top = `${Math.round(pv.y + 18)}px`;
  }
  if (clk) {
    clk.style.left = `${Math.round(pv.x + pv.width * 0.5)}px`;
    clk.style.top = `${Math.round(pv.y + pv.height * 0.15)}px`;
    clk.style.bottom = "";
  }
}

function syncMultiScreenAvailability() {
  const hasMulti = monitorViews().length >= 2;
  const row = $("screenLayoutOption");
  const btn = document.querySelector('[data-visual-option="screen_layout"]');
  if (row) row.hidden = !hasMulti;
  if (btn) btn.disabled = !hasMulti;
  if (!hasMulti && visualOptions.screen_layout !== "span") {
    visualOptions.screen_layout = "span";
    if (btn) updateVisualControl(btn, "span");
  }
}

function lyricViews() {
  const views = monitorViews();
  if (views.length < 2) return [primaryView()];
  if (visualOptions.screen_layout === "split") return views.slice(1);
  if (visualOptions.screen_layout === "lyrics_all") return views;
  if (visualOptions.screen_layout === "art_all") return [];
  return [primaryView()];
}

function updateLyricChat(songTime) {
  const chat = $("lyricChat");
  chat.hidden = displayMode !== "chat";
  if (chat.hidden) return;
  const lines = lyricsData.lines || [];
  let current = -1;
  for (let i = 0; i < lines.length && lines[i].start <= songTime; i++) current = i;
  const views = lyricViews();
  const signature = `${lyricsTrackId}:${current}:${visualOptions.screen_layout}:${visualOptions.emoji}:${W}:${H}:${views.length}`;
  if (signature === chatSignature) return;
  chatSignature = signature;
  chat.replaceChildren();
  for (const view of views) {
    const column = document.createElement("div");
    column.className = "lyric-chat__column";
    column.style.cssText = `left:${view.x + view.width * 0.15}px;top:${view.y + view.height * 0.12}px;width:${view.width * 0.7}px;height:${view.height * 0.7}px`;
    for (let i = Math.max(0, current - 5); i <= current; i++) {
      const bubble = document.createElement("div");
      bubble.className = i % 2 ? "lyric-chat__message lyric-chat__message--reply" : "lyric-chat__message";
      const lineText = lines[i].text;
      const emoji = visualOptions.emoji === "off" ? "" : emojiForText(lineText);
      if (emoji) {
        const txt = document.createTextNode(lineText + " ");
        const em = document.createElement("span");
        em.textContent = emoji;
        if (visualOptions.emoji === "mono") em.style.filter = "grayscale(1)";
        bubble.appendChild(txt);
        bubble.appendChild(em);
      } else {
        bubble.textContent = lineText;
      }
      column.appendChild(bubble);
    }
    chat.appendChild(column);
  }
}

// --- 60 FPS Render Loop ---
function render() {
  if (pausedForFullscreen) {
    rafId = null;
    return;
  }
  try {
  const songTime = getCurrentSongTime();

  updateLyricChat(songTime);
  if (trackState.is_playing && displayMode !== "chat") {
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

  syncPrimaryHudLayout();
  if ((visualOptions.art !== "off" || visualOptions.screen_layout === "split" || visualOptions.screen_layout === "art_all") && albumArt && albumArt.naturalWidth > 0 && albumArt.naturalHeight > 0 && albumCoverTrackId === (trackState.track_id || "")) {
    const views = monitorViews();
    const artViews = visualOptions.screen_layout === "split" && views.length > 1 ? views.slice(0, 1) : visualOptions.screen_layout === "art_all" ? views : [primaryView()];
    for (const view of artViews) {
      ctx.save();
      ctx.beginPath(); ctx.rect(view.x, view.y, view.width, view.height); ctx.clip();
      ctx.translate(view.x, view.y);
      const fit = Math.max(view.width / albumArt.naturalWidth, view.height / albumArt.naturalHeight);
      const zoom = visualOptions.art === "zoom" && !reducedMotion.matches
        ? 1.04 + 0.18 * (0.5 - 0.5 * Math.cos(songTime * 0.251))
        : 1;
      const panX = visualOptions.art === "zoom" && !reducedMotion.matches ? (0.5 + 0.5 * Math.sin(songTime * 0.14)) : 0.5;
      const panY = visualOptions.art === "zoom" && !reducedMotion.matches ? (0.5 + 0.5 * Math.cos(songTime * 0.11)) : 0.5;
      const width = albumArt.naturalWidth * fit * zoom;
      const height = albumArt.naturalHeight * fit * zoom;
      const x = (view.width - width) * panX;
      const y = (view.height - height) * panY;
      ctx.drawImage(albumArt, x, y, width, height);
      ctx.fillStyle = "rgba(0,0,0,.54)";
      ctx.fillRect(0, 0, view.width, view.height);
      ctx.restore();
    }
  }
  drawEdgeLighting(songTime, theme.rgb);

  const nowPerf = performance.now();
  const dtScale = Math.min(0.05, Math.max(0.001, (nowPerf - lastFramePerf) / 1000)) * 60;
  lastFramePerf = nowPerf;

  const trailLifeSec = 1.35 * (0.7 + 0.3 * starScale);
  shootingStars = shootingStars.filter(st => songTime - st.arriveAt <= trailLifeSec);
  pulseRings = pulseRings.filter(pr => songTime - pr.startAt <= 0.9);
  activeNodes = activeNodes.filter(node => songTime < node.expireAt);

  if (visualOptions.camera && !reducedMotion.matches && displayMode !== "chat") {
    const target = [...activeNodes].reverse().find(node => node.arriveAt <= songTime && node.wordEnd > songTime);
    const targetNx = target ? (0.5 - (target.nx ?? target.x / Math.max(1, W))) * 0.12 : 0;
    const targetNy = target ? (0.5 - (target.ny ?? target.y / Math.max(1, H))) * 0.12 : 0;
    const camLerp = 1 - Math.pow(0.965, dtScale);
    cameraX += (targetNx - cameraX) * camLerp;
    cameraY += (targetNy - cameraY) * camLerp;
  } else {
    cameraX = 0;
    cameraY = 0;
  }
  let gtaScale = 1;
  let gtaFlashAlpha = 0;
  if (visualOptions.gta_transition && !reducedMotion.matches && nowPerf < gtaTransitionUntil) {
    const gp = Math.max(0, Math.min(1, (nowPerf - gtaTransitionStart) / 1800));
    if (gp < 0.35) {
      const e = easeOutCubic(gp / 0.35);
      gtaScale = 1 - 0.22 * e;
      gtaFlashAlpha = 0.08 * e;
    } else if (gp < 0.65) {
      gtaScale = 0.78;
      gtaFlashAlpha = 0.08;
    } else {
      const e = easeOutCubic((gp - 0.65) / 0.35);
      gtaScale = 0.78 + 0.22 * e;
      gtaFlashAlpha = 0.08 * (1 - e);
    }
  }
  if (activeEffect === "ascii_matrix") {
    while (asciiDrops.length < 38) {
      asciiDrops.push({ x: Math.random() * W, y: Math.random() * H,
        speed: 0.45 + Math.random() * 1.15,
        ch: ASCII_CHARS[Math.floor(Math.random() * ASCII_CHARS.length)] });
    }
    const boost = 1 + (audioState.energy || 0) * 1.8;
    for (const dr of asciiDrops) {
      dr.y += dr.speed * boost * dtScale;
      if (dr.y > H + 20) {
        dr.y = -16;
        dr.x = Math.random() * W;
        dr.ch = ASCII_CHARS[Math.floor(Math.random() * ASCII_CHARS.length)];
      }
    }
  }

  for (const view of lyricViews()) {
  const vw = Math.max(1, view.width);
  const vh = Math.max(1, view.height);
  const pOff = pivotOffsetY(vw, vh);
  const fontSize = getFontSize(vw, vh);
  ctx.save();
  ctx.beginPath(); ctx.rect(view.x, view.y, vw, vh); ctx.clip();
  ctx.translate(view.x, view.y);
  const useCam = visualOptions.camera && !reducedMotion.matches && displayMode !== "chat";
  const viewScale = (useCam ? 1.08 : 1) * gtaScale;
  if (viewScale !== 1 || cameraX !== 0 || cameraY !== 0) {
    ctx.translate(vw / 2 + cameraX * vw, vh / 2 + cameraY * vh);
    ctx.scale(viewScale, viewScale);
    ctx.translate(-vw / 2, -vh / 2);
  }

  // 2. Visual Effect Layer (Shooting Star / Constellation / Beat Pulse / Minimal Drift)
  for (let i = shootingStars.length - 1; i >= 0; i--) {
    const st = shootingStars[i];
    const dur = Math.max(0.06, st.arriveAt - st.startAt);
    const p = (songTime - st.startAt) / dur;
    const afterSec = songTime - st.arriveAt;

    if (p < 0) continue;

    const sx0 = (st.nx0 !== undefined ? st.nx0 : st.x0 / Math.max(1, W)) * vw;
    const sy0 = (st.ny0 !== undefined ? st.ny0 : st.y0 / Math.max(1, H)) * vh - pOff;
    const sx1 = (st.nx1 !== undefined ? st.nx1 : st.x1 / Math.max(1, W)) * vw;
    const sy1 = (st.ny1 !== undefined ? st.ny1 : st.y1 / Math.max(1, H)) * vh - pOff;

    if (activeEffect === "shooting_star") {
      if (p <= 1.0) {
        const headP = easeOutCubic(Math.max(0, Math.min(1, p)));
        const tailP = easeOutCubic(Math.max(0, Math.min(1, p - 0.28))) * 0.42;
        const hx = sx0 + (sx1 - sx0) * headP;
        const hy = sy0 + (sy1 - sy0) * headP;
        const tx = sx0 + (sx1 - sx0) * tailP;
        const ty = sy0 + (sy1 - sy0) * tailP;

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
        const tx = sx0 + (sx1 - sx0) * shrink;
        const ty = sy0 + (sy1 - sy0) * shrink;

        ctx.save();
        ctx.lineCap = "round";
        const grad = ctx.createLinearGradient(tx, ty, sx1, sy1);
        grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        grad.addColorStop(0.65, `rgba(${cr}, ${cg}, ${cb}, ${(0.52 * decay).toFixed(4)})`);
        grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, ${(0.96 * decay).toFixed(4)})`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = (1.1 + 0.4 * decay) * starScale;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(sx1, sy1);
        ctx.stroke();
        ctx.restore();

        if (afterSec < 0.22) {
          drawStarPoint(sx1, sy1, 5.0 * starScale * (1 - afterSec / 0.22), 0.9 * (1 - afterSec / 0.22), theme.rgb);
        }
      }
    } else if (activeEffect === "constellation") {
      const prog = Math.min(1, p);
      const decay = p <= 1.0 ? 1 : Math.pow(Math.max(0, 1 - afterSec / (trailLifeSec * 1.35)), 1.4);
      const hx = sx0 + (sx1 - sx0) * easeOutCubic(prog);
      const hy = sy0 + (sy1 - sy0) * easeOutCubic(prog);
      ctx.save();
      ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${0.24 * decay})`;
      ctx.lineWidth = 1.0 * starScale;
      ctx.beginPath();
      ctx.moveTo(sx0, sy0);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${0.75 * decay})`;
      ctx.beginPath();
      ctx.arc(hx, hy, 2.4 * starScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }


  // ASCII Rain (5th visual effect)
  if (activeEffect === "ascii_matrix") {
    ctx.save();
    ctx.font = `500 ${Math.round(13 * Math.max(0.8, starScale))}px "Cascadia Mono", Consolas, monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${0.08 + (audioState.highs || 0) * 0.14})`;
    for (const dr of asciiDrops) {
      ctx.fillText(dr.ch, (dr.x / Math.max(1, W)) * vw, (dr.y / Math.max(1, H)) * vh);
    }
    ctx.restore();
  }

  // Beat Pulse Rings + Minimal Horizon Audio Waveform
  for (let i = pulseRings.length - 1; i >= 0; i--) {
    const pr = pulseRings[i];
    const age = songTime - pr.startAt;
    if (age >= 0 && activeEffect === "beat_pulse") {
      const t = age / 0.9;
      const r = 14 + pr.maxR * easeOutCubic(t);
      const a = (1 - t) * 0.42;
      const prx = (pr.nx !== undefined ? pr.nx : pr.x / Math.max(1, W)) * vw;
      const pry = (pr.ny !== undefined ? pr.ny : pr.y / Math.max(1, H)) * vh;
      ctx.save();
      ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${a})`;
      ctx.lineWidth = 1.4 * starScale;
      ctx.beginPath();
      ctx.arc(prx, pry, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  if ((activeEffect === "beat_pulse" || visualOptions.visualizer) && trackState.is_playing) {
    const bars = 28;
    const span = Math.min(520, vw * 0.36);
    const startX = (vw - span) * 0.5;
    const baseY = vh - 36;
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
  const beatBreath = theme.useGlow ? (audioState.beat_strength || 0) * 0.035 : 0;
  for (let i = activeNodes.length - 1; i >= 0; i--) {
    const n = activeNodes[i];
    if (songTime < n.arriveAt - 0.04) continue;

    const age = Math.max(0, songTime - (n.arriveAt - 0.04));
    const rem = n.expireAt - songTime;

    const fadeIn = easeOutCubic(Math.min(1, age / 0.18));
    const fadeOut = Math.pow(Math.max(0, Math.min(1, rem / 0.75)), 1.4);
    const alpha = Math.max(0, Math.min(1, fadeIn * fadeOut));
    const isCurrent = displayMode === "word" && songTime < n.wordEnd;
    const isActiveLine = displayMode === "line" && songTime < n.wordEnd + 0.25;
    const animationScale = visualOptions.text_animation === "pop" && !reducedMotion.matches ? 0.7 + 0.3 * easeOutCubic(Math.min(1, age / 0.3)) : 0.92 + 0.08 * fadeIn;
    const scale = (animationScale + beatBreath) * (isCurrent ? 1.3 : 1);
    const driftY = activeEffect === "minimal_drift" ? -age * 14 : 0;
    const offsetY = (1 - fadeIn) * (visualOptions.text_animation === "slide" && !reducedMotion.matches ? 32 : 8) + driftY;
    const nx = (n.nx !== undefined ? n.nx : n.x / Math.max(1, W)) * vw;
    const ny = (n.ny !== undefined ? n.ny : n.y / Math.max(1, H)) * vh;
    const px = nx;
    const py = ny - pOff;
    if (isCurrent) drawStarPoint(px, py, 8 * starScale, alpha, [255, 190, 100]);

    ctx.save();
    ctx.translate(nx, ny + offsetY);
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
    const emoji = visualOptions.emoji === "off" ? "" : emojiForText(n.text);
    const showEmoji = emoji && (isCurrent || isActiveLine || (displayMode === "word" && age < 1.15 && alpha > 0.25));
    const sprite = showEmoji ? getEmojiSprite(emoji, visualOptions.emoji === "mono") : null;
    if (sprite) {
      const esize = Math.round(fontSize * 0.72);
      const ey = -fontSize * 0.95 - (reducedMotion.matches ? 0 : Math.sin(age * 3) * 4);
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprite, -esize * 0.5, ey - esize * 0.5, esize, esize);
    }
    ctx.restore();
  }

  if (gtaFlashAlpha > 0.002) {
    ctx.fillStyle = `rgba(255, 255, 255, ${gtaFlashAlpha})`;
    ctx.fillRect(0, 0, vw, vh);
  }
  ctx.restore();
  }

  // Ensure audio visualizer renders on primary display even if lyricViews() is empty (e.g., multi-monitor art_all)
  if ((activeEffect === "beat_pulse" || visualOptions.visualizer) && trackState.is_playing && lyricViews().length === 0) {
    const pv = primaryView();
    const bars = 28;
    const span = Math.min(520, pv.width * 0.36);
    const startX = pv.x + (pv.width - span) * 0.5;
    const baseY = pv.y + pv.height - 36;
    ctx.save();
    ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, 0.28)`;
    for (let b = 0; b < bars; b++) {
      const norm = b / (bars - 1);
      const band = norm < 0.33 ? audioState.bass : norm < 0.66 ? audioState.mids : audioState.highs;
      const wave = 0.55 + 0.45 * Math.sin(songTime * 6 + b * 0.7);
      const bh = Math.max(3, (4 + band * 26 * wave) * starScale);
      ctx.fillRect(startX + norm * span, baseY - bh, 2.5, bh);
    }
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
        const days = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
        const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
        const hh = String(dt.getHours()).padStart(2, "0");
        const mm = String(dt.getMinutes()).padStart(2, "0");
        domAsciiClock.innerHTML = `<div class="ascii-clock-time">${hh}:${mm}</div><div class="ascii-clock-date">${days[dt.getDay()]} · ${months[dt.getMonth()]} ${dt.getDate()}</div>`;
      }
    }
  }
  } catch (err) {
    // Keep 60 FPS loop alive if a transient frame error occurs.
  } finally {
    if (!pausedForFullscreen) rafId = requestAnimationFrame(render);
  }
}
rafId = requestAnimationFrame(render);

// --- WebSocket Connection + Auto-Connect & Timing Healer Worker ---
let lastWsMessageAt = performance.now();
let wsConnectStartedAt = 0;
let wsReconnectDelay = 600;
let wsReconnectTimer = null;
let serverLyricsStatus = "idle";
let desktopSliderDragging = false;

function connectWS() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  clearTimeout(wsReconnectTimer);
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  wsConnectStartedAt = performance.now();
  ws = new WebSocket(`${proto}//${location.host}/ws`);
  ws.onopen = () => {
    lastWsMessageAt = performance.now();
    wsReconnectDelay = 600;
    lastLyricsPullAt = 0;
    sendWS({ action: "get_lyrics" });
  };
  ws.onerror = () => {
    try { ws.close(); } catch {}
  };
  ws.onmessage = (ev) => {
    lastWsMessageAt = performance.now();
    const msg = JSON.parse(ev.data);
    if (msg.type === "lyrics") {
      lyricsData = msg.data || { status: "idle", lines: [], words: [] };
      lyricsTrackId = msg.track_id || "";
      resetVisualTimeline();
      window.dispatchEvent(new CustomEvent("sws:lyrics", { detail: msg }));
    } else if (msg.type === "update_status") {
      syncUpdateUI(msg.data);
      const u = msg.data || {};
      if (u.update_available && u.latest_version) {
        showToast(`Update available: v${u.latest_version}`);
      } else if (u.error) {
        showToast("Update check failed (offline/rate-limited)");
      } else {
        showToast(`Up to date (v${u.current_version || "1.0.1"})`);
      }
    } else if (msg.type === "media_control_result") {
      window.dispatchEvent(new CustomEvent("sws:media_control_result", { detail: msg }));
    } else if (msg.type === "desktop_mouse" && isWallpaperQuery) {
      const dm = msg.data || {};
      window.dispatchEvent(new CustomEvent("sws:desktop_mouse", { detail: dm }));
      const scaleX = monitorLayout?.width ? W / monitorLayout.width : 1 / (window.devicePixelRatio || 1);
      const scaleY = monitorLayout?.height ? H / monitorLayout.height : 1 / (window.devicePixelRatio || 1);
      const cx = dm.x * scaleX;
      const cy = dm.y * scaleY;
      const arrowBtn = $("asciiArrowBtn");
      let overArrow = false;
      if (arrowBtn) {
        const ar = arrowBtn.getBoundingClientRect();
        overArrow = ar.width > 0
          ? (cx >= ar.left - 24 && cx <= ar.right + 16 && cy >= ar.top - 24 && cy <= ar.bottom + 24)
          : (cx >= W - 72 && Math.abs(cy - H * 0.5) <= 72);
        arrowBtn.classList.toggle("hover-active", overArrow);
      }

      if (dm.down && desktopSliderDragging) {
        const rangeEl = $("sdStarRange");
        if (rangeEl) {
          const rect = rangeEl.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (cx - rect.left) / Math.max(1, rect.width)));
          const val = (0.5 + ratio * 2.0).toFixed(1);
          if (rangeEl.value !== val) {
            rangeEl.value = val;
            rangeEl.oninput({ target: rangeEl });
          }
        }
      } else if (!dm.down) {
        desktopSliderDragging = false;
      }

      if (dm.clicked) {
        const el = document.elementFromPoint(cx, cy);
        if (el) {
          if (el.id === "sdStarRange") {
            desktopSliderDragging = true;
            const rect = el.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (cx - rect.left) / Math.max(1, rect.width)));
            const val = (0.5 + ratio * 2.0).toFixed(1);
            el.value = val;
            el.oninput({ target: el });
          } else {
            const target = el.closest("#asciiArrowBtn, #settingsDrawer button, #settingsDrawer label, #controlDock button");
            if (target) {
              target.click();
            } else if ($("settingsDrawer").classList.contains("open") && !el.closest("#settingsDrawer") && !el.closest("#mediaIsland")) {
              toggleSettingsDrawer(false);
            }
          }
        }
      }
    } else if (msg.type === "open_settings") {
      toggleSettingsDrawer(true);
    } else if (msg.type === "tick") {
      const d = msg.data;
      serverLyricsStatus = d.lyrics_status || "idle";
      window.dispatchEvent(new CustomEvent("sws:tick", { detail: d }));
      monitorLayout = d.monitor_layout || null;
      syncMultiScreenAvailability();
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
      if (d.visual_options && syncLocal) {
        const visSig = JSON.stringify(d.visual_options);
        if (visSig !== lastVisualUiSig) {
          lastVisualUiSig = visSig;
          Object.assign(visualOptions, d.visual_options);
          document.querySelectorAll("[data-visual-option]").forEach(control => {
            const value = visualOptions[control.dataset.visualOption];
            if (control.type === "checkbox") control.checked = !!value;
            else if (value !== undefined) updateVisualControl(control, value);
          });
        }
      }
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
        if ($("modeChatBtn")) $("modeChatBtn").classList.toggle("active", displayMode === "chat");
        $("sdWordBtn").classList.toggle("active", displayMode === "word");
        $("sdLineBtn").classList.toggle("active", displayMode === "line");
        $("sdChatBtn").classList.toggle("active", displayMode === "chat");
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

      const uiSig = `${activeTheme}|${activeFont}|${activeEffect}|${starScale}|${albumPalette.bg}|${albumPalette.fg}|${albumPalette.accent}`;
      if (uiSig !== lastUiSig) {
        lastUiSig = uiSig;
        applyThemeUI();
      }
      const trackChanged = tr.track_id !== lastTrackId;
      if (trackChanged) {
        const hadPrev = !!lastTrackId;
        lastTrackId = tr.track_id || "";
        albumCoverLoading = "";
        albumCoverFailedAt = 0;
        if (!tr.has_thumbnail) {
          albumCoverCanvas = null;
          albumArt = null;
          albumCoverTrackId = "";
          if ($("npCover")) {
            $("npCover").hidden = true;
            $("npCover").removeAttribute("src");
          }
        }
        if (hadPrev && lastTrackId && visualOptions.gta_transition && !reducedMotion.matches) {
          gtaTransitionStart = performance.now();
          gtaTransitionUntil = gtaTransitionStart + 1800;
        }
        resetVisualTimeline();
      }
      if (tr.has_thumbnail && tr.track_id) loadAlbumCover(tr.track_id);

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

      const statusSig = `${tr.title || ""}|${tr.artist || ""}|${demoMode ? 1 : 0}|${d.lyrics_status || ""}|${tr.is_playing ? 1 : 0}|${syncOffsetMs}|${wallpaperAttached ? 1 : 0}|${d.update?.latest_version || ""}|${d.update?.update_available ? 1 : 0}`;
      if (statusSig !== lastStatusUiSig) {
        lastStatusUiSig = statusSig;
        syncUpdateUI(d.update);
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
    }
  };
  ws.onclose = () => {
    ws = null;
    clearTimeout(wsReconnectTimer);
    wsReconnectTimer = setTimeout(connectWS, wsReconnectDelay);
    wsReconnectDelay = Math.min(3000, Math.round(wsReconnectDelay * 1.5));
  };
}
connectWS();

window.addEventListener("online", () => {
  wsReconnectDelay = 600;
  connectWS();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    if (!pausedForFullscreen && rafId === null) rafId = requestAnimationFrame(render);
    connectWS();
  }
});

// Auto-connect, lyric sync & timing self-healer worker
setInterval(() => {
  const nowPerf = performance.now();
  if (!window.__swsAndroidBridgeInstalled) {
    if (!ws || ws.readyState === WebSocket.CLOSED) {
      connectWS();
    } else if (ws.readyState === WebSocket.CONNECTING && (nowPerf - wsConnectStartedAt > 2500)) {
      try { ws.close(); } catch {}
      ws = null;
      connectWS();
    } else if (ws.readyState === WebSocket.OPEN && (nowPerf - lastWsMessageAt > 4500)) {
      try { ws.close(); } catch {}
      ws = null;
      connectWS();
    }
    if ((!ws || ws.readyState !== WebSocket.OPEN) && (nowPerf - lastWsMessageAt > 3000)) {
      fetch("/api/state").then(r => r.ok ? r.json() : null).then(d => {
        if (d) {
          trackState = d.track || trackState;
          serverLyricsStatus = d.lyrics_status || serverLyricsStatus;
        }
      }).catch(() => {});
    }
  }
  if (trackState.has_thumbnail && trackState.track_id && albumCoverTrackId !== trackState.track_id) {
    loadAlbumCover(trackState.track_id);
  } else if ($("npCover") && (!trackState.has_thumbnail || albumCoverTrackId !== trackState.track_id)) {
    $("npCover").hidden = true;
  }
  if (!demoMode && trackState.track_id && (serverLyricsStatus === "synced" || serverLyricsStatus === "estimated") && lyricsTrackId !== trackState.track_id && nowPerf - lastLyricsPullAt > 1200) {
    lastLyricsPullAt = nowPerf;
    sendWS({ action: "get_lyrics" });
  }
  if (trackState.is_playing && displayMode !== "chat" && (lyricsData.lines || []).length > 0 && activeNodes.length === 0) {
    const st = getCurrentSongTime();
    const hasActiveNow = (lyricsData.lines || []).some(ln => ln.start <= st && (ln.end || ln.start) >= st - 0.35);
    if (hasActiveNow) {
      resetVisualTimeline();
      scheduleUpcomingLyrics(st);
    }
  }
}, 1500);

// --- Controls & Auto-Hide Dock ---
function sendWS(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}
window.swsSendWS = sendWS;

function setDisplayMode(mode) {
  displayMode = mode;
  lastThemeSetAt = performance.now();
  $("modeWordBtn").classList.toggle("active", mode === "word");
  $("modeLineBtn").classList.toggle("active", mode === "line");
  if ($("modeChatBtn")) $("modeChatBtn").classList.toggle("active", mode === "chat");
  $("sdWordBtn").classList.toggle("active", mode === "word");
  $("sdLineBtn").classList.toggle("active", mode === "line");
  $("sdChatBtn").classList.toggle("active", mode === "chat");
  resetVisualTimeline();
  sendWS({ action: "set_display_mode", display_mode: mode });
  showToast(mode === "word" ? "Word-by-Word Mode" : mode === "chat" ? "Chat Mode" : "Phrase Mode");
}

$("modeWordBtn").onclick = () => setDisplayMode("word");
$("modeLineBtn").onclick = () => setDisplayMode("line");
if ($("modeChatBtn")) $("modeChatBtn").onclick = () => setDisplayMode("chat");
$("sdWordBtn").onclick = () => setDisplayMode("word");
$("sdLineBtn").onclick = () => setDisplayMode("line");
$("sdChatBtn").onclick = () => setDisplayMode("chat");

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
  btn.setAttribute("aria-expanded", String(open));
  drawer.setAttribute("aria-hidden", String(!open));
  drawer.inert = !open;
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
    if (displayMode !== "chat") {
      resetVisualTimeline();
      scheduleUpcomingLyrics(getCurrentSongTime());
    }
    sendWS({ action: "set_effect", effect_style: activeEffect });
    showToast(`Effect: ${btn.textContent}`);
  };
});

const visualChoices = {
  screen_layout: [["span", "Spanning"], ["split", "Art + lyrics"], ["lyrics_all", "Lyrics on all"], ["art_all", "Art on all"]],
  edge: [["off", "Off"], ["album", "Album color"], ["rgb", "RGB"]],
  art: [["off", "Off"], ["cover", "Full screen"], ["zoom", "Moving zoom"]],
  text_animation: [["fade", "Fade"], ["pop", "Pop"], ["slide", "Slide"]],
  emoji: [["off", "Off"], ["color", "Color"], ["mono", "Monochrome"]]
};

function updateVisualControl(control, value) {
  const choices = visualChoices[control.dataset.visualOption] || [];
  const choice = choices.find(item => item[0] === value);
  if (choice) control.firstElementChild.textContent = choice[1];
}

document.querySelectorAll("[data-settings-tab]").forEach(tab => {
  tab.addEventListener("click", () => {
    const group = tab.dataset.settingsTab;
    document.querySelectorAll("[data-settings-tab]").forEach(item => {
      const active = item === tab;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-settings-section]").forEach(section => {
      section.hidden = section.dataset.settingsSection !== group;
    });
    $("settingsDrawer").scrollTop = 0;
  });
});
document.querySelector('[data-settings-tab="look"]').click();

document.querySelectorAll("[data-visual-option]").forEach(control => {
  const key = control.dataset.visualOption;
  if (control.type !== "checkbox") updateVisualControl(control, visualOptions[key]);
  control.addEventListener(control.type === "checkbox" ? "change" : "click", () => {
    if (key === "screen_layout" && monitorViews().length < 2) return;
    const choices = visualChoices[key];
    const value = control.type === "checkbox" ? control.checked : choices[(choices.findIndex(item => item[0] === visualOptions[key]) + 1) % choices.length][0];
    visualOptions[key] = value;
    if (control.type !== "checkbox") updateVisualControl(control, value);
    lastVisualUiSig = JSON.stringify(visualOptions);
    lastThemeSetAt = performance.now();
    if (key === "gta_transition" && value && !reducedMotion.matches) {
      gtaTransitionStart = performance.now();
      gtaTransitionUntil = gtaTransitionStart + 1800;
    }
    sendWS({ action: "set_visual_options", options: { [key]: value } });
  });
});

if ($("sdRefetchBtn")) {
  $("sdRefetchBtn").onclick = () => {
    sendWS({ action: "refetch_lyrics" });
    showToast("Refreshing lyrics from LRCLIB...");
  };
}

let lastUpdateSig = "";
function syncUpdateUI(u) {
  if (!u) return;
  const sig = `${u.current_version || ""}|${u.latest_version || ""}|${u.update_available ? 1 : 0}`;
  if (sig === lastUpdateSig) return;
  lastUpdateSig = sig;
  const verEl = $("sdVersionTag");
  if (verEl && u.current_version) verEl.textContent = `v${u.current_version}`;
  const btn = $("sdUpdateBtn");
  if (btn) {
    btn.hidden = !u.update_available;
    if (u.update_available && u.latest_version) {
      btn.textContent = `⬆ Update to v${u.latest_version}`;
    }
  }
}

if ($("sdUpdateBtn")) {
  $("sdUpdateBtn").onclick = async () => {
    showToast("Starting update...");
    try {
      const r = await fetch("/api/update/apply", { method: "POST" });
      if (!r.ok) throw new Error("HTTP " + r.status);
    } catch {
      sendWS({ action: "apply_update" });
    }
  };
}

if ($("sdCheckUpdateBtn")) {
  $("sdCheckUpdateBtn").onclick = () => {
    sendWS({ action: "check_updates" });
    showToast("Checking GitHub releases...");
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
    lastThemeSetAt = performance.now();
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
    const modes = ["word", "line", "chat"];
    setDisplayMode(modes.includes(arg) ? arg : modes[(modes.indexOf(displayMode) + 1) % modes.length]);
  } else if (cmd === "gta") {
    visualOptions.gta_transition = !visualOptions.gta_transition;
    const cb = document.querySelector('[data-visual-option="gta_transition"]');
    if (cb) cb.checked = visualOptions.gta_transition;
    lastVisualUiSig = JSON.stringify(visualOptions);
    lastThemeSetAt = performance.now();
    if (visualOptions.gta_transition && !reducedMotion.matches) {
      gtaTransitionStart = performance.now();
      gtaTransitionUntil = gtaTransitionStart + 1800;
    }
    sendWS({ action: "set_visual_options", options: { gta_transition: visualOptions.gta_transition } });
    showToast(visualOptions.gta_transition ? "GTA Switch ON" : "GTA Switch OFF");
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
  } else if (cmd === "update") {
    if ($("sdUpdateBtn") && !$("sdUpdateBtn").hidden) {
      $("sdUpdateBtn").click();
    } else {
      sendWS({ action: "check_updates" });
      showToast("Checking GitHub releases...");
    }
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
    const modes = ["word", "line", "chat"];
    setDisplayMode(modes[(modes.indexOf(displayMode) + 1) % modes.length]);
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
syncMultiScreenAvailability();
