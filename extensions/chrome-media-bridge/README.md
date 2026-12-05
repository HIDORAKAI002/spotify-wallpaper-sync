# Chrome / Edge Media Bridge Extension (Optional)

When Windows `NPSMSvc` (Now Playing Session Manager Service) freezes or times out, loading this tiny unpacked extension gives millisecond-exact `navigator.mediaSession` timestamps, artwork, and album metadata exclusively from Spotify Web (`https://open.spotify.com`).

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this `extensions/chrome-media-bridge` folder.
4. Refresh Spotify Web (`open.spotify.com`) — Spotify Wallpaper Sync automatically locks onto your Spotify playback while ignoring anime, YouTube, and other browser tabs.
