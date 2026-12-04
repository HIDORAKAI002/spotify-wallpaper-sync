(() => {
  const island = document.getElementById("mediaIsland");
  if (!island) return;
  const title = island.querySelector("[data-island-title]");
  const artist = island.querySelector("[data-island-artist]");
  const lyric = island.querySelector("[data-island-lyric]");
  const cover = island.querySelector("[data-island-cover]");
  const toggle = island.querySelector('[data-island-command="toggle"]');
  let track = {};
  let lyrics = [];
  let lyricTrackId = "";
  let syncOffsetMs = 0;
  let coverTrackId = "";
  let coverFailedAt = 0;
  let previousSignature = "";
  let hideTimer;
  let monitorLayout = null;
  let monitorSignature = "";
  let anchorPos = 0;
  let anchorWall = performance.now() / 1000;
  let errorNotice = "";
  let errorUntil = 0;
  const wallpaperMode = new URLSearchParams(location.search).get("wallpaper") === "1";

  function positionIsland() {
    const monitors = monitorLayout?.monitors || [];
    if (!monitorLayout?.width || !monitorLayout?.height || monitors.length <= 1) {
      island.style.left = "";
      island.style.top = "";
      return;
    }
    const primary = monitors.find(m => m.primary) || monitors[0];
    if (!primary) return;
    const scaleX = window.innerWidth / monitorLayout.width;
    const scaleY = window.innerHeight / monitorLayout.height;
    island.style.left = `${(primary.x + primary.width * 0.5) * scaleX}px`;
    island.style.top = `${primary.y * scaleY + 14}px`;
  }
  window.addEventListener("resize", positionIsland);

  function reveal() {
    clearTimeout(hideTimer);
    island.classList.add("is-open");
  }
  function dismiss() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!island.matches(":hover") && !island.contains(document.activeElement)) island.classList.remove("is-open");
    }, 600);
  }
  island.addEventListener("mouseenter", reveal);
  island.addEventListener("mouseleave", dismiss);
  island.addEventListener("focusin", reveal);
  island.addEventListener("focusout", dismiss);

  cover.addEventListener("load", () => {
    cover.hidden = false;
  });
  cover.addEventListener("error", () => {
    cover.hidden = true;
    coverFailedAt = performance.now();
    coverTrackId = "";
  });

  function currentTimeSec() {
    let t = anchorPos;
    if (track.is_playing) {
      t += Math.max(0, performance.now() / 1000 - anchorWall);
    }
    return t + syncOffsetMs / 1000;
  }

  function draw() {
    const nowPerf = performance.now();
    const controls = track.controls || {};
    let line = null;
    if (lyricTrackId && lyricTrackId === track.track_id) {
      const songTime = currentTimeSec();
      for (let i = lyrics.length - 1; i >= 0; i--) {
        if (lyrics[i].start <= songTime) {
          if (!lyrics[i].end || songTime <= lyrics[i].end + 0.6) line = lyrics[i];
          break;
        }
      }
    }
    const activeError = nowPerf < errorUntil ? errorNotice : "";
    const lyricText = activeError || (line?.text || "");
    const signature = [
      track.track_id || "",
      track.title || "",
      track.artist || "",
      track.is_playing ? 1 : 0,
      track.has_thumbnail ? 1 : 0,
      controls.play ? 1 : 0,
      controls.pause ? 1 : 0,
      controls.toggle ? 1 : 0,
      controls.next ? 1 : 0,
      controls.previous ? 1 : 0,
      lyricText,
    ].join("|");
    if (signature !== previousSignature) {
      previousSignature = signature;
      title.textContent = track.title || "No media playing";
      artist.textContent = track.artist || "Play a song to begin";
      lyric.textContent = lyricText;
      toggle.textContent = track.is_playing ? "❚❚" : "▶";
      toggle.setAttribute("aria-label", track.is_playing ? "Pause" : "Play");
      for (const button of island.querySelectorAll("[data-island-command]")) {
        const command = button.dataset.islandCommand;
        const supported = command === "toggle"
          ? (controls.toggle || (track.is_playing ? controls.pause : controls.play))
          : controls[command];
        button.disabled = !supported;
      }
    }
    if (track.has_thumbnail && track.track_id) {
      if (coverTrackId !== track.track_id && (nowPerf - coverFailedAt > 3500)) {
        coverTrackId = track.track_id;
        cover.src = `/api/thumbnail?t=${encodeURIComponent(track.track_id)}&_=${Date.now()}`;
      }
    } else if (coverTrackId || !cover.hidden) {
      coverTrackId = "";
      cover.hidden = true;
      cover.removeAttribute("src");
    }
  }

  island.addEventListener("click", (event) => {
    const button = event.target.closest("[data-island-command]");
    if (!button || button.disabled || typeof window.swsSendWS !== "function") return;
    let command = button.dataset.islandCommand;
    if (command === "toggle" && !track.controls?.toggle) command = track.is_playing ? "pause" : "play";
    window.swsSendWS({ action: "media_control", command });
  });

  window.addEventListener("sws:tick", (ev) => {
    const data = ev.detail || {};
    const prevId = track.track_id || "";
    const prevPlaying = !!track.is_playing;
    track = data.track || {};
    syncOffsetMs = data.sync_offset_ms || 0;
    const nowS = performance.now() / 1000;
    const est = anchorPos + (prevPlaying ? Math.max(0, nowS - anchorWall) : 0);
    const diff = (track.position_sec || 0) - est;
    if (track.track_id !== prevId || !track.is_playing || (track.is_playing && !prevPlaying) || Math.abs(diff) > 0.25) {
      anchorPos = track.position_sec || 0;
      anchorWall = nowS;
    } else if (Math.abs(diff) > 0.04) {
      anchorPos += diff * 0.25;
    }
    const layout = data.monitor_layout;
    if (layout) {
      const mSig = `${layout.x},${layout.y},${layout.width},${layout.height}:${(layout.monitors || []).map(m => `${m.x},${m.y},${m.width},${m.height},${m.primary}`).join(";")}`;
      if (mSig !== monitorSignature) {
        monitorSignature = mSig;
        monitorLayout = layout;
        positionIsland();
      }
    }
    draw();
  });

  window.addEventListener("sws:lyrics", (ev) => {
    const msg = ev.detail || {};
    lyricTrackId = msg.track_id || "";
    lyrics = msg.data?.lines || [];
    previousSignature = "";
    draw();
  });

  window.addEventListener("sws:desktop_mouse", (ev) => {
    if (!wallpaperMode) return;
    const mouse = ev.detail || {};
    if (mouse.near_island) reveal(); else dismiss();
    if (mouse.on_desktop && mouse.clicked) {
      const scaleX = monitorLayout?.width ? window.innerWidth / monitorLayout.width : 1 / (window.devicePixelRatio || 1);
      const scaleY = monitorLayout?.height ? window.innerHeight / monitorLayout.height : 1 / (window.devicePixelRatio || 1);
      const target = document.elementFromPoint(mouse.x * scaleX, mouse.y * scaleY);
      const button = target?.closest("[data-island-command]");
      if (button && island.contains(button)) button.click();
    }
  });

  window.addEventListener("sws:media_control_result", (ev) => {
    const res = ev.detail || {};
    if (!res.ok && res.error) {
      errorNotice = res.error;
      errorUntil = performance.now() + 2600;
      draw();
      setTimeout(draw, 2700);
    }
  });
})();
