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
let albumCoverLoadedAt = 0;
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
const domNpProgress = $("npProgress");
const domAsciiHud = $("asciiHud");
const domAsciiClock = $("asciiClock");

function loadAlbumCover(tid) {
  if (!tid || albumCoverTrackId === tid || albumCoverLoading === tid) return;
  if (albumCoverFailedAt && performance.now() - albumCoverFailedAt < 4000) return;
  albumCoverLoading = tid;
  const img = new Image();
  img.onload = () => {
    if (albumCoverLoading !== tid) return;
    const iw = img.naturalWidth || img.width || 0;
    const ih = img.naturalHeight || img.height || 0;
    if (iw <= 0 || ih <= 0) {
      albumCoverLoading = "";
      albumCoverFailedAt = performance.now();
      return;
    }
    const off = document.createElement("canvas");
    off.width = 960;
    off.height = 960;
    const octx = off.getContext("2d");
    const side = Math.min(iw, ih);
    const sx = (iw - side) * 0.5;
    const sy = (ih - side) * 0.5;
    octx.filter = "blur(22px) saturate(1.18)";
    octx.drawImage(img, sx, sy, side, side, -48, -48, 1056, 1056);
    octx.filter = "none";
    octx.fillStyle = "rgba(6, 6, 10, 0.52)";
    octx.fillRect(0, 0, 960, 960);
    albumArt = img;
    albumCoverCanvas = off;
    albumCoverTrackId = tid;
    albumCoverLoadedAt = performance.now();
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
const MAX_CONCURRENT_WORDS = 8;
let activeNodes = [];     // { id, text, x, y, nx, ny, pivotX, pivotY, arriveAt, wordEnd, expireAt, evictAt, emojiSide }
let shootingStars = [];   // { x0, y0, x1, y1, nx0, ny0, nx1, ny1, arcBend, startAt, arriveAt }
let pulseRings = [];      // { x, y, nx, ny, startAt, maxR }
let scheduledIds = new Set();
const ASCII_CHARS = [".", ":", "·", "∶", "✦", "+", "*"];
let lastPivot = { x: W * 0.5, y: H * 0.45 };
let prevPrevPivot = { x: W * 0.35, y: H * 0.38 };
let lastSector = -1;
let prevSector = -1;
let trajectorySeq = 0;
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
    ? Math.max(38, Math.min(82, Math.round(ref * 0.045)))
    : Math.max(22, Math.min(44, Math.round(ref * 0.025)));
}

function pivotOffsetY(viewW = W, viewH = H) {
  return Math.round(getFontSize(viewW, viewH) * 0.68);
}

function _gridSector(nx, ny) {
  const col = Math.min(2, Math.max(0, Math.floor(nx * 3)));
  const row = Math.min(1, Math.max(0, Math.floor(ny * 2)));
  return row * 3 + col;
}

function pickCleanPosition(prevX, prevY) {
  const marginX = Math.max(170, W * 0.13);
  const marginY = Math.max(130, H * 0.16);
  const maxX = Math.max(marginX + 20, W - marginX);
  const maxY = Math.max(marginY + 20, H - Math.max(135, H * 0.16));
  const minSpread = Math.min(260, Math.min(W, H) * 0.25);
  const maxSpread = Math.min(920, Math.max(W, H) * 0.66);

  const prevDx = prevX - prevPrevPivot.x;
  const prevDy = prevY - prevPrevPivot.y;
  const prevLen = Math.hypot(prevDx, prevDy);

  let best = { x: W * 0.5, y: H * 0.48, sector: 1 };
  let bestScore = -1e9;

  for (let attempt = 0; attempt < 52; attempt++) {
    const x = marginX + Math.random() * Math.max(1, maxX - marginX);
    const y = marginY + Math.random() * Math.max(1, maxY - marginY);
    const nx = x / Math.max(1, W);
    const ny = y / Math.max(1, H);
    const sector = _gridSector(nx, ny);

    const distPrev = Math.hypot(x - prevX, y - prevY);
    let score = Math.random() * 26;
    if (distPrev >= minSpread && distPrev <= maxSpread) score += 160;
    else score -= Math.abs(distPrev - (minSpread + maxSpread) * 0.5) * 0.42;

    // Prevent bouncing X -> Y -> X between two sectors or reversing vector 180deg
    if (sector === lastSector) score -= 180;
    if (sector === prevSector) score -= 240;
    if (prevLen > 40 && distPrev > 40) {
      const cosAngle = ((x - prevX) * prevDx + (y - prevY) * prevDy) / (distPrev * prevLen);
      if (cosAngle < -0.55) score -= (-cosAngle) * 260;
    }

    // Repel strongly from the 8 active words so none overlap
    for (const n of activeNodes) {
      if (n.evictAt !== null && n.evictAt !== undefined) continue;
      const d = Math.hypot(x - n.x, y - n.y);
      if (d < 245) score -= (245 - d) * 4.5;
    }

    if (score > bestScore) {
      bestScore = score;
      best = { x, y, sector };
    }
  }
  prevSector = lastSector;
  lastSector = best.sector;
  prevPrevPivot = { x: prevX, y: prevY };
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
  lastSector = -1;
  prevSector = -1;
  lastPivot = { x: W * 0.5, y: H * 0.45, nx: 0.5, ny: 0.45 };
  prevPrevPivot = { x: W * 0.35, y: H * 0.38 };
}

function scheduleUpcomingLyrics(songTime) {
  if (!demoMode && trackState.track_id && lyricsTrackId && lyricsTrackId !== trackState.track_id) {
    lyricsData = { status: "loading", lines: [], words: [] };
    return;
  }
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
      trajectorySeq++;
      const arcBend = (trajectorySeq % 2 === 0 ? 1 : -1) * (0.14 + (trajectorySeq % 3) * 0.05);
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
          arcBend,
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
        maxR: (95 + (audioState.beat_strength || 0) * 65) * starScale,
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
        expireAt: Math.max(item.end + 8.5, arriveAt + 9.0),
        evictAt: null,
        emojiSide: (trajectorySeq % 2 === 0) ? "left" : "right",
      });

      // Enforce strictly up to MAX_CONCURRENT_WORDS (8) visible: 9th evicts 1st smoothly
      const liveNodes = activeNodes.filter(n => n.evictAt === null);
      if (liveNodes.length > MAX_CONCURRENT_WORDS) {
        const overflow = liveNodes.length - MAX_CONCURRENT_WORDS;
        for (let k = 0; k < overflow; k++) {
          liveNodes[k].evictAt = Math.max(songTime, arriveAt - 0.02);
        }
      }

      lastPivot = { x: pivotX, y: pivotY, nx: pos.nx, ny: pos.ny };
      lastArriveAt = arriveAt;
      hasLastPivot = true;
    }
  }
}

// Speed-ramp easing for crisp word settle; smooth cubic/back glide for entrances
function easeOutExpo(t) {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function easeOutCubic(t) {
  return t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t) {
  const c1 = 1.45;
  const c3 = c1 + 1;
  const u = Math.max(0, Math.min(1, t)) - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

function quadPoint(p0, pc, p1, t) {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * pc + t * t * p1;
}

const SCRAMBLE_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*";
const TEXT_ANIM_ORDER = ["fade", "pop", "slide", "curtain", "cylinder", "scramble", "skew_bounce", "blur_reveal", "converge"];

function getScrambledWord(word, enterP, seed) {
  if (!word || enterP >= 0.92) return word;
  const lockRatio = easeOutCubic(Math.min(1, enterP / 0.92));
  const locked = Math.floor(lockRatio * word.length);
  const step = Math.floor(enterP * 16);
  let out = "";
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (i < locked || /\s|[.,!?'"()-]/.test(ch)) {
      out += ch;
    } else {
      const idx = Math.abs(seed * 31 + i * 17 + step * 7) % SCRAMBLE_GLYPHS.length;
      out += SCRAMBLE_GLYPHS[idx];
    }
  }
  return out;
}

function computeTextAnimState(animMode, enterP, evictFade, naturalFade, isCurrent) {
  const state = {
    scaleX: 1,
    scaleY: 1,
    skewX: 0,
    enterY: 0,
    clipRatio: 1,
    letterSpacingExtra: 0,
    blurPx: 0,
    ghostAlpha: 0,
  };
  if (reducedMotion.matches) {
    state.scaleX = 0.98 + 0.02 * easeOutCubic(enterP);
    state.scaleY = state.scaleX;
    return state;
  }
  const eCubic = easeOutCubic(enterP);
  const eExpo = easeOutExpo(enterP);
  const eBack = easeOutBack(enterP);
  const exitFactor = Math.min(evictFade, naturalFade);

  switch (animMode) {
    case "pop":
      state.scaleX = 0.62 + 0.38 * eBack;
      state.scaleY = state.scaleX;
      state.enterY = (1 - eExpo) * 12;
      break;
    case "slide":
      state.scaleX = 0.96 + 0.04 * eCubic;
      state.scaleY = state.scaleX;
      state.enterY = (1 - eExpo) * 36;
      break;
    case "curtain":
      state.scaleX = 0.97 + 0.03 * eCubic;
      state.scaleY = state.scaleX;
      state.enterY = (1 - eExpo) * 10;
      state.clipRatio = Math.max(0.02, eExpo * (exitFactor < 0.85 ? Math.max(0.05, exitFactor / 0.85) : 1));
      state.ghostAlpha = isCurrent ? 0.11 : 0;
      break;
    case "cylinder": {
      const pitch = (1 - eExpo) * (Math.PI * 0.48);
      state.scaleX = 0.92 + 0.08 * eCubic;
      state.scaleY = Math.max(0.08, Math.cos(pitch));
      state.enterY = -Math.sin(pitch) * 18;
      state.ghostAlpha = isCurrent ? 0.10 : 0;
      break;
    }
    case "scramble":
      state.scaleX = 0.98 + 0.02 * eCubic;
      state.scaleY = state.scaleX;
      state.enterY = (1 - eExpo) * 8;
      state.ghostAlpha = isCurrent ? 0.12 : 0;
      break;
    case "skew_bounce":
      state.scaleX = 0.84 + 0.16 * eBack;
      state.scaleY = state.scaleX;
      state.skewX = (1 - eBack) * -0.34;
      state.enterY = (1 - eBack) * 24;
      state.ghostAlpha = isCurrent ? 0.11 : 0;
      break;
    case "blur_reveal": {
      const enterBlur = (1 - easeOutCubic(Math.min(1, enterP / 0.88))) * 9.5;
      const exitBlur = exitFactor < 0.9 ? (1 - exitFactor / 0.9) * 7.5 : 0;
      state.blurPx = enterBlur + exitBlur;
      state.scaleX = 1.07 - 0.07 * eCubic;
      state.scaleY = state.scaleX;
      state.enterY = (1 - eExpo) * 8;
      break;
    }
    case "converge":
      state.scaleX = 0.96 + 0.04 * eCubic;
      state.scaleY = state.scaleX;
      state.letterSpacingExtra = (1 - eExpo) * 0.42;
      state.enterY = (1 - eExpo) * 8;
      state.ghostAlpha = isCurrent ? 0.11 : 0;
      break;
    default:
      state.scaleX = 0.94 + 0.06 * eCubic;
      state.scaleY = state.scaleX;
      state.enterY = (1 - eExpo) * 12;
      break;
  }
  return state;
}

function drawSpacedWord(displayStr, centerX, extraPx, doStroke) {
  if (extraPx <= 0.6 || displayStr.length <= 1) {
    if (doStroke) ctx.strokeText(displayStr, centerX, 0);
    else ctx.fillText(displayStr, centerX, 0);
    return;
  }
  const chars = Array.from(displayStr);
  const widths = chars.map(ch => ctx.measureText(ch).width);
  let totalW = 0;
  for (let c = 0; c < widths.length; c++) totalW += widths[c] + (c > 0 ? extraPx : 0);
  let cursor = centerX - totalW * 0.5;
  for (let c = 0; c < chars.length; c++) {
    const cx = cursor + widths[c] * 0.5;
    if (doStroke) ctx.strokeText(chars[c], cx, 0);
    else ctx.fillText(chars[c], cx, 0);
    cursor += widths[c] + extraPx;
  }
}

function drawEditorialLyricRun(displayStr, textX, alpha, rgb, fontSize, useGlow, animState, sprite, emojiX, esize) {
  const [cr, cg, cb] = rgb;
  const glowA = (alpha * 0.18).toFixed(4);
  const strokeA = (alpha * animState.ghostAlpha).toFixed(4);
  const mainA = alpha.toFixed(4);
  const extraPx = animState.letterSpacingExtra * fontSize;
  const useBlur = animState.blurPx >= 0.4 && "filter" in ctx;

  if (useBlur) ctx.filter = `blur(${animState.blurPx.toFixed(1)}px)`;

  if (animState.clipRatio < 0.995) {
    const rawW = ctx.measureText(displayStr).width + Math.max(0, displayStr.length - 1) * extraPx + (sprite ? esize + fontSize * 0.4 : 0);
    const boxW = Math.max(20, rawW + 24);
    const clipW = boxW * animState.clipRatio;
    ctx.beginPath();
    ctx.rect(-boxW * 0.5, -fontSize * 0.9, clipW, fontSize * 1.85);
    ctx.clip();
  }

  if (animState.ghostAlpha > 0.01) {
    ctx.save();
    ctx.scale(1.08, 1.08);
    ctx.lineWidth = Math.max(1, fontSize * 0.022);
    ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${strokeA})`;
    drawSpacedWord(displayStr, textX, extraPx, true);
    ctx.restore();
  }

  if (useGlow) {
    ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${glowA})`;
    if (extraPx > 0.6) drawSpacedWord(displayStr, textX, extraPx, false);
    else ctx.fillText(displayStr, textX, 1.5);
  }
  ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${mainA})`;
  drawSpacedWord(displayStr, textX, extraPx, false);

  if (sprite) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, emojiX - esize * 0.5, -esize * 0.5, esize, esize);
  }
  if (useBlur) ctx.filter = "none";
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
  document.querySelectorAll("[data-text-anim]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.textAnim === visualOptions.text_animation);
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

function _buildChatWordSpan(text, wordIdx, emojiMode) {
  const span = document.createElement("span");
  span.className = "chat-word";
  span.textContent = text;
  if (emojiMode === "mono") span.style.filter = "grayscale(1)";
  span.dataset.wordIdx = String(wordIdx);
  span.dataset.rawText = text;
  return span;
}

function _animateChatWords(bubble, animMode, baseDelayMs = 0) {
  if (reducedMotion.matches) return;
  const spans = Array.from(bubble.querySelectorAll(".chat-word"));
  if (spans.length === 0) return;

  const ease = "cubic-bezier(0.16, 1, 0.3, 1)";
  const easeSpring = "cubic-bezier(0.34, 1.56, 0.64, 1)";
  spans.forEach((span, idx) => {
    const delay = baseDelayMs + Math.min(idx * 42, 340);
    if (typeof span.animate !== "function") return;
    switch (animMode) {
      case "pop":
        span.animate(
          [
            { opacity: 0, transform: "scale(0.65) translateY(8px)" },
            { opacity: 1, transform: "scale(1.06) translateY(-1px)", offset: 0.72 },
            { opacity: 1, transform: "scale(1) translateY(0)" },
          ],
          { duration: 420, delay, easing: easeSpring, fill: "both" }
        );
        break;
      case "slide":
        span.animate(
          [
            { opacity: 0, transform: "translateY(16px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 440, delay, easing: ease, fill: "both" }
        );
        break;
      case "curtain":
        span.animate(
          [
            { opacity: 0, clipPath: "inset(0 100% 0 0)", transform: "translateY(6px)" },
            { opacity: 1, clipPath: "inset(0 0% 0 0)", transform: "translateY(0)" },
          ],
          { duration: 460, delay, easing: ease, fill: "both" }
        );
        break;
      case "cylinder":
        span.animate(
          [
            { opacity: 0, transform: "perspective(360px) rotateX(-80deg) translateY(8px)" },
            { opacity: 1, transform: "perspective(360px) rotateX(0deg) translateY(0)" },
          ],
          { duration: 480, delay, easing: ease, fill: "both" }
        );
        break;
      case "skew_bounce":
        span.animate(
          [
            { opacity: 0, transform: "skewX(-18deg) translateY(14px) scale(0.88)" },
            { opacity: 1, transform: "skewX(3deg) translateY(-1px) scale(1.02)", offset: 0.7 },
            { opacity: 1, transform: "skewX(0deg) translateY(0) scale(1)" },
          ],
          { duration: 460, delay, easing: easeSpring, fill: "both" }
        );
        break;
      case "blur_reveal":
        span.animate(
          [
            { opacity: 0, filter: "blur(8px)", transform: "scale(1.06) translateY(4px)" },
            { opacity: 1, filter: "blur(0px)", transform: "scale(1) translateY(0)" },
          ],
          { duration: 480, delay, easing: ease, fill: "both" }
        );
        break;
      case "converge":
        span.animate(
          [
            { opacity: 0, letterSpacing: "0.22em", transform: "scale(1.04)" },
            { opacity: 1, letterSpacing: "0em", transform: "scale(1)" },
          ],
          { duration: 460, delay, easing: ease, fill: "both" }
        );
        break;
      case "scramble": {
        span.animate(
          [
            { opacity: 0, transform: "translateY(6px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 360, delay, easing: ease, fill: "both" }
        );
        const orig = span.dataset.rawText || "";
        if (orig.length > 0 && !/^\s+$/.test(orig)) {
          const startAt = performance.now() + delay;
          const dur = 360;
          const tickScramble = () => {
            if (!span.isConnected) return;
            const p = Math.max(0, Math.min(1, (performance.now() - startAt) / dur));
            span.textContent = p >= 0.96 ? orig : getScrambledWord(orig, p, idx + 3);
            if (p < 0.96) requestAnimationFrame(tickScramble);
          };
          requestAnimationFrame(tickScramble);
        }
        break;
      }
      default:
        span.animate(
          [
            { opacity: 0, transform: "translateY(10px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 420, delay, easing: ease, fill: "both" }
        );
        break;
    }
  });
}

function _animateChatBubbleEnter(bubble, isReply, baseDelayMs = 0) {
  if (reducedMotion.matches || typeof bubble.animate !== "function") return;
  const shiftX = isReply ? 14 : -14;
  bubble.animate(
    [
      { opacity: 0, transform: `translate3d(${shiftX}px, 22px, 0) scale(0.9)` },
      { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
    ],
    { duration: 460, delay: baseDelayMs, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" }
  );
}

function _exitChatBubble(el, colRect) {
  el.dataset.leaving = "1";
  el.classList.add("lyric-chat__message--leaving");
  if (reducedMotion.matches || typeof el.animate !== "function") {
    el.remove();
    return;
  }
  const rect = el.getBoundingClientRect();
  el.style.position = "absolute";
  el.style.left = `${rect.left - colRect.left}px`;
  el.style.top = `${rect.top - colRect.top}px`;
  el.style.width = `${rect.width}px`;
  const anim = el.animate(
    [
      { opacity: parseFloat(getComputedStyle(el).opacity) || 1, transform: "translateY(0) scale(1)", filter: "blur(0px)" },
      { opacity: 0, transform: "translateY(-22px) scale(0.94)", filter: "blur(4px)" },
    ],
    { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "forwards" }
  );
  anim.onfinish = () => el.remove();
}

function _makeChatBubble(idx, lineText, isReply, enterAnim, baseDelayMs = 0) {
  const bubble = document.createElement("div");
  bubble.className = isReply ? "lyric-chat__message lyric-chat__message--reply" : "lyric-chat__message";
  const emoji = visualOptions.emoji === "off" ? "" : emojiForText(lineText);
  let wIdx = 0;

  if (emoji && idx % 2 === 0) {
    bubble.appendChild(_buildChatWordSpan(emoji, wIdx++, visualOptions.emoji));
    bubble.appendChild(document.createTextNode(" "));
  }
  const tokens = String(lineText || "").split(/(\s+)/);
  for (const tok of tokens) {
    if (!tok) continue;
    if (/^\s+$/.test(tok)) {
      bubble.appendChild(document.createTextNode(tok));
    } else {
      bubble.appendChild(_buildChatWordSpan(tok, wIdx++, ""));
    }
  }
  if (emoji && idx % 2 !== 0) {
    bubble.appendChild(document.createTextNode(" "));
    bubble.appendChild(_buildChatWordSpan(emoji, wIdx++, visualOptions.emoji));
  }

  if (enterAnim) {
    _animateChatBubbleEnter(bubble, isReply, baseDelayMs);
    _animateChatWords(bubble, visualOptions.text_animation || "fade", baseDelayMs + 40);
  }
  return bubble;
}

function updateLyricChat(songTime) {
  const chat = $("lyricChat");
  chat.hidden = displayMode !== "chat";
  if (chat.hidden) return;
  if (!demoMode && trackState.track_id && lyricsTrackId && lyricsTrackId !== trackState.track_id) {
    lyricsData = { status: "loading", lines: [], words: [] };
    chatSignature = "";
  }
  const lines = lyricsData.lines || [];
  let current = -1;
  for (let i = 0; i < lines.length && lines[i].start <= songTime; i++) current = i;
  const views = lyricViews();
  const signature = `${lyricsTrackId}:${current}:${visualOptions.screen_layout}:${visualOptions.emoji}:${W}:${H}:${views.length}`;
  if (signature === chatSignature) return;
  chatSignature = signature;

  // Keep existing bubbles mounted so FLIP glide + per-word animations never stutter or reset
  const startIdx = Math.max(0, current - 5);
  const viewReset = chat.children.length !== views.length;
  if (viewReset) chat.replaceChildren();

  views.forEach((view, vIdx) => {
    let column = chat.children[vIdx];
    if (!column) {
      column = document.createElement("div");
      column.className = "lyric-chat__column";
      chat.appendChild(column);
    }
    column.style.cssText = `left:${view.x + view.width * 0.14}px;top:${view.y + view.height * 0.12}px;width:${view.width * 0.72}px;height:${view.height * 0.72}px`;
    const colRect = column.getBoundingClientRect();

    const existingByKey = new Map();
    const oldTops = new Map();
    for (const el of Array.from(column.children)) {
      if (el.dataset.leaving === "1") continue;
      const key = el.dataset.msgKey;
      if (key) {
        existingByKey.set(key, el);
        oldTops.set(key, el.getBoundingClientRect().top);
      }
    }

    const wantedKeys = new Set();
    for (let i = startIdx; i <= current; i++) {
      wantedKeys.add(`${lyricsTrackId}:${i}`);
    }
    for (const [key, el] of existingByKey.entries()) {
      if (!wantedKeys.has(key)) {
        existingByKey.delete(key);
        _exitChatBubble(el, colRect);
      }
    }

    const initialCascade = existingByKey.size === 0;
    let prevBubble = null;
    for (let i = startIdx; i <= current; i++) {
      const key = `${lyricsTrackId}:${i}`;
      let bubble = existingByKey.get(key);
      const depthFromBottom = current - i;
      if (!bubble) {
        const cascadeDelay = initialCascade ? (i - startIdx) * 55 : 0;
        bubble = _makeChatBubble(i, lines[i].text, i % 2 === 1, true, cascadeDelay);
        bubble.dataset.msgKey = key;
        if (prevBubble && prevBubble.parentNode === column) prevBubble.after(bubble);
        else column.prepend(bubble);
      }
      bubble.classList.toggle("is-current", i === current);
      bubble.style.opacity = depthFromBottom === 0 ? "1" : String(Math.max(0.42, 0.9 - depthFromBottom * 0.11));
      prevBubble = bubble;
    }

    // Native Web Animations API FLIP vertical glide on existing siblings
    if (!reducedMotion.matches) {
      for (const [key, el] of existingByKey.entries()) {
        if (!el.isConnected || el.dataset.leaving === "1") continue;
        const oldTop = oldTops.get(key);
        if (oldTop === undefined) continue;
        const newTop = el.getBoundingClientRect().top;
        const deltaY = oldTop - newTop;
        if (Math.abs(deltaY) > 1 && typeof el.animate === "function") {
          el.animate(
            [{ transform: `translateY(${deltaY}px)` }, { transform: "translateY(0px)" }],
            { duration: 500, easing: "cubic-bezier(0.16, 1, 0.3, 1)", composite: "add" }
          );
        }
      }
    }
  });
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

  // 1. Theme Background + smooth cover fade-in
  const nowPerf = performance.now();
  const coverFade = albumCoverLoadedAt > 0
    ? easeOutCubic(Math.min(1, Math.max(0, (nowPerf - albumCoverLoadedAt) / 550)))
    : 1;
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);
  if (theme.useCover && albumCoverCanvas && albumCoverTrackId === (trackState.track_id || "")) {
    const scale = Math.max(W / albumCoverCanvas.width, H / albumCoverCanvas.height);
    const dw = albumCoverCanvas.width * scale;
    const dh = albumCoverCanvas.height * scale;
    ctx.save();
    ctx.globalAlpha = coverFade;
    ctx.drawImage(albumCoverCanvas, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
    ctx.restore();
  } else if (theme.useBgWash || theme.useCover) {
    const washKey = `${W}x${H}:${cr},${cg},${cb}`;
    if (washKey !== cachedWashKey || !cachedWashGrad) {
      cachedWashKey = washKey;
      const g = ctx.createRadialGradient(W * 0.5, H * 0.48, 0, W * 0.5, H * 0.48, Math.max(W, H) * 0.65);
      g.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0.22)`);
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
      ctx.globalAlpha = coverFade;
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
      ctx.globalAlpha = 1;
      ctx.fillStyle = "rgba(0,0,0,.52)";
      ctx.fillRect(0, 0, view.width, view.height);
      ctx.restore();
    }
  }
  drawEdgeLighting(songTime, theme.rgb);

  const dtScale = Math.min(0.05, Math.max(0.001, (nowPerf - lastFramePerf) / 1000)) * 60;
  lastFramePerf = nowPerf;

  const exitDurationSec = 0.48;
  const trailLifeSec = 3.8 * (0.75 + 0.25 * starScale);
  shootingStars = shootingStars.filter(st => songTime - st.arriveAt <= trailLifeSec);
  if (shootingStars.length > MAX_CONCURRENT_WORDS + 3) {
    shootingStars = shootingStars.slice(-(MAX_CONCURRENT_WORDS + 3));
  }
  pulseRings = pulseRings.filter(pr => songTime - pr.startAt <= 1.75);
  activeNodes = activeNodes.filter(node => {
    if (node.evictAt !== null && node.evictAt !== undefined) {
      return songTime < node.evictAt + exitDurationSec;
    }
    return songTime < node.expireAt;
  });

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

  // 2. Visual Effect Layer (Curved Shooting Star / Constellation / Beat Pulse / Minimal Drift)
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
    const dx = sx1 - sx0;
    const dy = sy1 - sy0;
    const bend = st.arcBend || 0;
    const cpx = (sx0 + sx1) * 0.5 - dy * bend;
    const cpy = (sy0 + sy1) * 0.5 + dx * bend;

    if (activeEffect === "shooting_star") {
      if (p <= 1.0) {
        const headP = easeOutCubic(Math.max(0, Math.min(1, p)));
        const tailP = easeOutCubic(Math.max(0, Math.min(1, p - 0.28))) * 0.36;
        const hx = quadPoint(sx0, cpx, sx1, headP);
        const hy = quadPoint(sy0, cpy, sy1, headP);
        const tx = quadPoint(sx0, cpx, sx1, tailP);
        const ty = quadPoint(sy0, cpy, sy1, tailP);

        ctx.save();
        ctx.lineCap = "round";
        const grad = ctx.createLinearGradient(tx, ty, hx, hy);
        grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        grad.addColorStop(0.6, `rgba(${cr}, ${cg}, ${cb}, 0.52)`);
        grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0.96)`);

        const drawArcSeg = (steps) => {
          ctx.beginPath();
          for (let s = 0; s <= steps; s++) {
            const tp = tailP + (headP - tailP) * (s / steps);
            const ax = quadPoint(sx0, cpx, sx1, tp);
            const ay = quadPoint(sy0, cpy, sy1, tp);
            if (s === 0) ctx.moveTo(ax, ay);
            else ctx.lineTo(ax, ay);
          }
          ctx.stroke();
        };

        ctx.strokeStyle = grad;
        ctx.globalAlpha = 0.24;
        ctx.lineWidth = 4.2 * starScale;
        drawArcSeg(10);

        ctx.globalAlpha = 1.0;
        ctx.lineWidth = 1.6 * starScale;
        drawArcSeg(10);
        ctx.restore();

        drawStarPoint(hx, hy, 5.6 * starScale, 1.0, theme.rgb);
      } else {
        const decay = Math.pow(Math.max(0, 1 - afterSec / trailLifeSec), 1.35);
        const shrink = 0.36 + (1 - decay) * 0.58;
        const tx = quadPoint(sx0, cpx, sx1, shrink);
        const ty = quadPoint(sy0, cpy, sy1, shrink);

        ctx.save();
        ctx.lineCap = "round";
        const grad = ctx.createLinearGradient(tx, ty, sx1, sy1);
        grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        grad.addColorStop(0.6, `rgba(${cr}, ${cg}, ${cb}, ${(0.48 * decay).toFixed(4)})`);
        grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, ${(0.92 * decay).toFixed(4)})`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = (1.1 + 0.5 * decay) * starScale;
        ctx.beginPath();
        for (let s = 0; s <= 10; s++) {
          const tp = shrink + (1 - shrink) * (s / 10);
          const ax = quadPoint(sx0, cpx, sx1, tp);
          const ay = quadPoint(sy0, cpy, sy1, tp);
          if (s === 0) ctx.moveTo(ax, ay);
          else ctx.lineTo(ax, ay);
        }
        ctx.stroke();
        ctx.restore();

        if (afterSec < 0.36) {
          const glowDecay = 1 - afterSec / 0.36;
          drawStarPoint(sx1, sy1, 5.2 * starScale * glowDecay, 0.9 * glowDecay, theme.rgb);
        }
      }
    } else if (activeEffect === "constellation") {
      const prog = Math.min(1, p);
      const decay = p <= 1.0 ? 1 : Math.pow(Math.max(0, 1 - afterSec / (trailLifeSec * 1.2)), 1.25);
      const hx = sx0 + (sx1 - sx0) * easeOutCubic(prog);
      const hy = sy0 + (sy1 - sy0) * easeOutCubic(prog);
      ctx.save();
      ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${(0.34 * decay).toFixed(4)})`;
      ctx.lineWidth = 1.2 * starScale;
      ctx.beginPath();
      ctx.moveTo(sx0, sy0);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${(0.85 * decay).toFixed(4)})`;
      ctx.beginPath();
      ctx.arc(hx, hy, 2.8 * starScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Persistent Constellation web across currently visible words (up to 8 nodes)
  if (activeEffect === "constellation" && activeNodes.length >= 2) {
    ctx.save();
    for (let i = 1; i < activeNodes.length; i++) {
      const a = activeNodes[i - 1];
      const b = activeNodes[i];
      if (songTime < b.arriveAt - 0.04) continue;
      const ax = (a.nx !== undefined ? a.nx : a.x / Math.max(1, W)) * vw;
      const ay = (a.ny !== undefined ? a.ny : a.y / Math.max(1, H)) * vh - pOff;
      const bx = (b.nx !== undefined ? b.nx : b.x / Math.max(1, W)) * vw;
      const by = (b.ny !== undefined ? b.ny : b.y / Math.max(1, H)) * vh - pOff;
      const evA = a.evictAt ? Math.max(0, 1 - (songTime - a.evictAt) / exitDurationSec) : 1;
      const evB = b.evictAt ? Math.max(0, 1 - (songTime - b.evictAt) / exitDurationSec) : 1;
      const lineAlpha = Math.min(evA, evB) * 0.24;
      if (lineAlpha <= 0.01) continue;
      ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${lineAlpha.toFixed(4)})`;
      ctx.lineWidth = 1.1 * starScale;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.restore();
  }


  // ASCII Rain (5th visual effect)
  if (activeEffect === "ascii_matrix") {
    ctx.save();
    ctx.font = `500 ${Math.round(13 * Math.max(0.8, starScale))}px "Cascadia Mono", Consolas, monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${(0.10 + (audioState.highs || 0) * 0.16).toFixed(4)})`;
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
      const t = Math.min(1, age / 1.75);
      const r = 14 + pr.maxR * 1.25 * easeOutCubic(t);
      const a = Math.pow(Math.max(0, 1 - t), 1.3) * 0.45;
      const prx = (pr.nx !== undefined ? pr.nx : pr.x / Math.max(1, W)) * vw;
      const pry = (pr.ny !== undefined ? pr.ny : pr.y / Math.max(1, H)) * vh;
      ctx.save();
      ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${a.toFixed(4)})`;
      ctx.lineWidth = 1.5 * starScale;
      ctx.beginPath();
      ctx.arc(prx, pry, r, 0, Math.PI * 2);
      ctx.stroke();
      if (t > 0.15) {
        const innerT = (t - 0.15) / 0.85;
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${((1 - innerT) * 0.25).toFixed(4)})`;
        ctx.beginPath();
        ctx.arc(prx, pry, 8 + pr.maxR * 0.72 * easeOutCubic(innerT), 0, Math.PI * 2);
        ctx.stroke();
      }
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

  // 3. Smooth Entrance & 8-Word FIFO Dissolve Editorial Typography + Inline Emojis
  const beatBreath = theme.useGlow ? (audioState.beat_strength || 0) * 0.035 : 0;
  for (let i = activeNodes.length - 1; i >= 0; i--) {
    const n = activeNodes[i];
    if (songTime < n.arriveAt - 0.06) continue;

    const age = Math.max(0, songTime - (n.arriveAt - 0.06));
    const rem = n.expireAt - songTime;

    const enterP = Math.min(1, age / 0.46);
    const fadeIn = easeOutCubic(enterP);
    const evictFade = (n.evictAt !== null && n.evictAt !== undefined)
      ? Math.pow(Math.max(0, 1 - Math.max(0, songTime - n.evictAt) / exitDurationSec), 1.4)
      : 1;
    const naturalFade = Math.pow(Math.max(0, Math.min(1, rem / 1.2)), 1.35);
    const alpha = Math.max(0, Math.min(1, fadeIn * naturalFade * evictFade));
    if (alpha <= 0.008) continue;

    const isCurrent = displayMode === "word" && songTime < n.wordEnd;
    const isActiveLine = displayMode === "line" && songTime < n.wordEnd + 0.25;
    const animMode = visualOptions.text_animation || "fade";
    const animState = computeTextAnimState(animMode, enterP, evictFade, naturalFade, isCurrent || isActiveLine);
    const exitScale = (n.evictAt !== null && n.evictAt !== undefined)
      ? 0.92 + 0.08 * evictFade
      : 1;
    const liveMult = (isCurrent ? 1.22 : 1) * exitScale;
    const scaleX = (animState.scaleX + beatBreath) * liveMult;
    const scaleY = (animState.scaleY + beatBreath) * liveMult;

    const exitY = (n.evictAt !== null && n.evictAt !== undefined) ? (1 - evictFade) * -12 : 0;
    const floatY = activeEffect === "minimal_drift"
      ? -age * 7
      : (reducedMotion.matches ? 0 : Math.sin(age * 2.1 + i * 0.9) * 2.5);
    const offsetY = animState.enterY + exitY + floatY;

    const nx = (n.nx !== undefined ? n.nx : n.x / Math.max(1, W)) * vw;
    const ny = (n.ny !== undefined ? n.ny : n.y / Math.max(1, H)) * vh;
    const px = nx;
    const py = ny - pOff;
    if (isCurrent) drawStarPoint(px, py, 8 * starScale, alpha, [255, 190, 100]);

    const renderedText = (animMode === "scramble" && !reducedMotion.matches)
      ? getScrambledWord(n.text, enterP, (n.id || 1) + i)
      : n.text;

    ctx.save();
    ctx.translate(nx, ny + offsetY);
    if (animState.skewX !== 0) {
      ctx.transform(1, 0, animState.skewX, 1, 0, 0);
    }
    ctx.scale(scaleX, scaleY);
    ctx.font = getCanvasFont(fontSize);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const emoji = visualOptions.emoji === "off" ? "" : emojiForText(n.text);
    const sprite = emoji ? getEmojiSprite(emoji, visualOptions.emoji === "mono") : null;
    let textX = 0;
    let emojiX = 0;
    let esize = 0;
    if (sprite) {
      const extraSpreadW = (animState.letterSpacingExtra || 0) * fontSize * Math.max(0, renderedText.length - 1);
      const textW = ctx.measureText(renderedText).width + extraSpreadW;
      esize = Math.round(fontSize * 0.68);
      const gap = Math.round(fontSize * 0.24);
      const totalW = textW + gap + esize;
      if (n.emojiSide === "left") {
        emojiX = -totalW * 0.5 + esize * 0.5;
        textX = emojiX + esize * 0.5 + gap + textW * 0.5;
      } else {
        textX = -totalW * 0.5 + textW * 0.5;
        emojiX = textX + textW * 0.5 + gap + esize * 0.5;
      }
    }

    drawEditorialLyricRun(renderedText, textX, alpha, [cr, cg, cb], fontSize, theme.useGlow, animState, sprite, emojiX, esize);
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

  // Mini EQ bars + playback progress bar in Now Playing badge
  if (domNpEq && domNpEq.children.length === 3) {
    const eqBars = domNpEq.children;
    eqBars[0].style.height = `${Math.max(4, Math.round(4 + audioState.bass * 10))}px`;
    eqBars[1].style.height = `${Math.max(4, Math.round(4 + audioState.mids * 10))}px`;
    eqBars[2].style.height = `${Math.max(4, Math.round(4 + audioState.highs * 10))}px`;
  }
  if (domNpProgress) {
    const dur = trackState.duration_sec || 0;
    const pct = dur > 0 ? Math.max(0, Math.min(100, (songTime / dur) * 100)) : 0;
    domNpProgress.style.width = `${pct.toFixed(1)}%`;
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
      if (!demoMode && lastTrackId && msg.track_id && msg.track_id !== lastTrackId) return;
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
        showToast(`Up to date (v${u.current_version || "1.1.0"})`);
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
          document.querySelectorAll("[data-text-anim]").forEach(btn => {
            btn.classList.toggle("active", btn.dataset.textAnim === visualOptions.text_animation);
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
      if (d.strip_light) {
        syncStripUI(d.strip_light);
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
        if (!demoMode && tr.track_id !== lyricsTrackId) {
          lyricsData = { status: d.lyrics_status || "loading", lines: [], words: [] };
          lyricsTrackId = "";
        }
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

      const needLyricsSync = demoMode
        ? (lyricsTrackId !== "demo::fox")
        : (
            (d.lyrics_status !== "loading" && (d.lyrics_track_id || "") !== lyricsTrackId) ||
            (!!tr.track_id && lyricsTrackId !== tr.track_id && (d.lyrics_status === "synced" || d.lyrics_status === "estimated"))
          );
      if (needLyricsSync && performance.now() - lastLyricsPullAt > 450) {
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
        if (!d) return;
        const nextTr = d.track || {};
        if ((nextTr.track_id || "") !== lastTrackId) {
          lastTrackId = nextTr.track_id || "";
          lyricsData = { status: d.lyrics_status || "loading", lines: [], words: [] };
          lyricsTrackId = "";
          resetVisualTimeline();
          lastStatusUiSig = "";
        }
        trackState = nextTr;
        serverLyricsStatus = d.lyrics_status || serverLyricsStatus;
        if ($("npTitle")) $("npTitle").textContent = nextTr.title || "Waiting for Spotify...";
        if ($("npArtist")) $("npArtist").textContent = nextTr.artist || "Play any track on Spotify or click Try Demo";
      }).catch(() => {
        if (nowPerf - lastWsMessageAt > 6500 && $("npBadge")) {
          $("npBadge").textContent = "OFFLINE";
          $("npBadge").className = "np-badge";
        }
      });
    }
  }
  if (trackState.has_thumbnail && trackState.track_id && albumCoverTrackId !== trackState.track_id) {
    loadAlbumCover(trackState.track_id);
  } else if ($("npCover") && (!trackState.has_thumbnail || albumCoverTrackId !== trackState.track_id)) {
    $("npCover").hidden = true;
  }
  if (!demoMode && trackState.track_id && lyricsTrackId !== trackState.track_id && nowPerf - lastLyricsPullAt > 1200) {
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
  if (mode !== "chat" && $("lyricChat")) {
    $("lyricChat").replaceChildren();
  }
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

function applyDrawerStagger() {
  if (reducedMotion.matches) return;
  let visibleIdx = 0;
  document.querySelectorAll(".settings-drawer [data-settings-section]").forEach(section => {
    if (section.hidden) {
      section.classList.remove("sd-enter");
      return;
    }
    section.style.setProperty("--stagger-i", String(visibleIdx++));
    section.classList.remove("sd-enter");
    void section.offsetHeight;
    section.classList.add("sd-enter");
  });
}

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
  if (open) applyDrawerStagger();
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
  text_animation: [
    ["fade", "Fade"],
    ["pop", "Pop"],
    ["slide", "Slide"],
    ["curtain", "Curtain"],
    ["cylinder", "Cylinder"],
    ["scramble", "Scramble"],
    ["skew_bounce", "Skew Bounce"],
    ["blur_reveal", "Optical Focus"],
    ["converge", "Converge"],
  ],
  emoji: [["off", "Off"], ["color", "Color"], ["mono", "Monochrome"]]
};

function setTextAnimation(value, announce = true) {
  if (!TEXT_ANIM_ORDER.includes(value)) return;
  visualOptions.text_animation = value;
  const cycleBtn = document.querySelector('[data-visual-option="text_animation"]');
  if (cycleBtn) updateVisualControl(cycleBtn, value);
  document.querySelectorAll("[data-text-anim]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.textAnim === value);
  });
  lastVisualUiSig = JSON.stringify(visualOptions);
  lastThemeSetAt = performance.now();
  if (displayMode === "chat") {
    document.querySelectorAll(".lyric-chat__message.is-current").forEach(b => _animateChatWords(b, value, 0));
  }
  sendWS({ action: "set_visual_options", options: { text_animation: value } });
  if (announce) {
    const label = (visualChoices.text_animation.find(item => item[0] === value) || [])[1] || value;
    showToast(`Text FX: ${label}`);
  }
}

document.querySelectorAll("[data-text-anim]").forEach(btn => {
  btn.onclick = () => setTextAnimation(btn.dataset.textAnim, true);
});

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
    if ($("settingsDrawer").classList.contains("open")) applyDrawerStagger();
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
    if (key === "text_animation") {
      setTextAnimation(value, false);
      return;
    }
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

let stripState = { available: false, enabled: false, connected: false, connecting: false, scanning: false, address: "", name: "", protocol: "melk_oa", color_order: "RGB", last_rgb: [0, 0, 0], devices: [], error: null };
let lastStripUiSig = "";
const STRIP_ORDERS = ["RGB", "GRB", "BRG", "RBG", "GBR", "BGR"];

function syncStripUI(sl) {
  if (!sl) return;
  stripState = sl;
  const sig = JSON.stringify(sl);
  if (sig === lastStripUiSig) return;
  lastStripUiSig = sig;

  const avail = sl.available !== false;
  if ($("sdStripEnable")) {
    $("sdStripEnable").checked = !!sl.enabled;
    $("sdStripEnable").disabled = !avail;
  }
  const statusText = $("sdStripStatusText");
  const dot = $("sdStripDot");
  if (statusText && dot) {
    if (!avail) {
      statusText.textContent = "BLE unavailable";
      dot.style.background = "rgba(255, 90, 90, 0.7)";
      dot.style.boxShadow = "none";
    } else if (sl.scanning) {
      statusText.textContent = "Scanning BLE...";
      dot.style.background = "#fbbf24";
      dot.style.boxShadow = "0 0 8px rgba(251, 191, 36, 0.65)";
    } else if (sl.connecting) {
      statusText.textContent = `Connecting ${sl.name || "..."}`;
      dot.style.background = "#60a5fa";
      dot.style.boxShadow = "0 0 8px rgba(96, 165, 250, 0.65)";
    } else if (sl.connected) {
      statusText.textContent = sl.name || "Connected";
      const [sr, sg, sb] = sl.last_rgb || [255, 255, 255];
      const liveCss = (sr + sg + sb > 12) ? `rgb(${sr}, ${sg}, ${sb})` : "#4ade80";
      dot.style.background = liveCss;
      dot.style.boxShadow = `0 0 9px ${liveCss}`;
    } else if (sl.error) {
      statusText.textContent = "Retry / Scan";
      dot.style.background = "rgba(255, 110, 110, 0.85)";
      dot.style.boxShadow = "none";
    } else if (sl.address) {
      statusText.textContent = `${sl.name || sl.address} (Idle)`;
      dot.style.background = "rgba(255, 255, 255, 0.35)";
      dot.style.boxShadow = "none";
    } else {
      statusText.textContent = "Not paired";
      dot.style.background = "rgba(255, 255, 255, 0.28)";
      dot.style.boxShadow = "none";
    }
  }
  if ($("sdStripScanBtn")) {
    $("sdStripScanBtn").disabled = !avail || !!sl.scanning;
    $("sdStripScanBtn").textContent = sl.scanning ? "Scanning..." : "Scan BLE";
  }
  if ($("sdStripToggleBtn")) {
    const canAct = avail && (sl.connected || !!sl.address) && !sl.connecting;
    $("sdStripToggleBtn").disabled = !canAct;
    $("sdStripToggleBtn").textContent = sl.connected ? "Disconnect" : (sl.connecting ? "Connecting..." : "Connect");
    $("sdStripToggleBtn").classList.toggle("active", !!sl.connected);
  }
  if ($("sdStripOrderBtn")) {
    $("sdStripOrderBtn").textContent = `${sl.color_order || "RGB"} ↻`;
  }
  if ($("sdStripSourceTag")) {
    $("sdStripSourceTag").textContent = sl.plugin_installed ? "Installed" : "Built-in";
  }
  const listEl = $("sdStripList");
  if (listEl) {
    const devs = Array.isArray(sl.devices) ? sl.devices : [];
    listEl.hidden = devs.length === 0;
    const devSig = devs.map(d => `${d.address}|${d.name}|${d.rssi}`).join(";");
    if (listEl.dataset.sig !== devSig) {
      listEl.dataset.sig = devSig;
      listEl.replaceChildren();
      devs.slice(0, 6).forEach(dev => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sd-choice sd-strip-dev";
        if (sl.address && sl.address === dev.address) btn.classList.add("active");
        const labelSpan = document.createElement("span");
        labelSpan.textContent = `${dev.likely_led ? "★ " : ""}${dev.name || dev.address}`;
        const protoSpan = document.createElement("span");
        protoSpan.style.opacity = "0.6";
        protoSpan.textContent = dev.suggested_protocol || "ble";
        btn.appendChild(labelSpan);
        btn.appendChild(protoSpan);
        btn.onclick = () => {
          sendWS({
            action: "strip_connect",
            address: dev.address,
            name: dev.name,
            protocol: dev.suggested_protocol || "melk_oa",
          });
          showToast(`Connecting to ${dev.name || dev.address}...`);
        };
        listEl.appendChild(btn);
      });
    }
  }
}

if ($("sdStripEnable")) {
  $("sdStripEnable").onchange = (e) => {
    const next = !!e.target.checked;
    sendWS({ action: "strip_set_enabled", enabled: next });
    if (next && !stripState.address) {
      sendWS({ action: "strip_scan" });
      showToast("Scanning for Bluetooth RGB strip...");
    } else {
      showToast(next ? "RGB Strip Sync ON" : "RGB Strip Sync OFF");
    }
  };
}
if ($("sdStripScanBtn")) {
  $("sdStripScanBtn").onclick = () => {
    sendWS({ action: "strip_scan" });
    showToast("Scanning Bluetooth LE LED strips...");
  };
}
if ($("sdStripToggleBtn")) {
  $("sdStripToggleBtn").onclick = () => {
    if (stripState.connected) {
      sendWS({ action: "strip_disconnect" });
      showToast("Disconnecting RGB strip...");
    } else if (stripState.address) {
      sendWS({ action: "strip_connect", address: stripState.address, name: stripState.name, protocol: stripState.protocol });
      showToast(`Connecting to ${stripState.name || stripState.address}...`);
    }
  };
}
if ($("sdStripOrderBtn")) {
  $("sdStripOrderBtn").onclick = () => {
    const cur = stripState.color_order || "RGB";
    const next = STRIP_ORDERS[(STRIP_ORDERS.indexOf(cur) + 1) % STRIP_ORDERS.length];
    sendWS({ action: "strip_set_color_order", color_order: next });
    showToast(`Strip wiring: ${next}`);
  };
}
if ($("sdStripCopyBtn")) {
  const PLUGIN_CMD = "irm https://raw.githubusercontent.com/HIDORAKAI002/spotify-wallpaper-sync/main/plugins/install-rgb-strip.ps1 | iex";
  $("sdStripCopyBtn").onclick = async () => {
    try {
      await navigator.clipboard.writeText(PLUGIN_CMD);
      showToast("Plugin 1-line install command copied!");
    } catch {
      showToast("Command: " + PLUGIN_CMD);
    }
  };
}

let hideTimer = null;
function revealDock() {
  if (isWallpaperQuery) return;
  $("controlDock").classList.remove("hidden");
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => $("controlDock").classList.add("hidden"), 3800);
}
window.addEventListener("mousemove", (e) => {
  revealDock();
  if (!isWallpaperQuery && !reducedMotion.matches && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    document.documentElement.style.setProperty("--px", `${(nx * 3.5).toFixed(2)}px`);
    document.documentElement.style.setProperty("--py", `${(ny * 3.5).toFixed(2)}px`);
  }
});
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
  } else if (cmd === "anim" || cmd === "text") {
    const next = TEXT_ANIM_ORDER.includes(arg) ? arg : TEXT_ANIM_ORDER[(TEXT_ANIM_ORDER.indexOf(visualOptions.text_animation) + 1) % TEXT_ANIM_ORDER.length];
    setTextAnimation(next, true);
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
  } else if (k === "a") {
    const next = TEXT_ANIM_ORDER[(TEXT_ANIM_ORDER.indexOf(visualOptions.text_animation) + 1) % TEXT_ANIM_ORDER.length];
    setTextAnimation(next, true);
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
