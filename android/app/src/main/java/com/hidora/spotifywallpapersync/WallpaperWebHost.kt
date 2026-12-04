package com.hidora.spotifywallpapersync

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream

class WallpaperWebHost(
    private val context: Context,
    private val isWallpaperMode: Boolean
) {
    private val prefs = context.getSharedPreferences("sws_prefs", Context.MODE_PRIVATE)
    private val mainHandler = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val audio = AudioAnalyzer(context)
    private val demoLyrics = LyricsEngine.buildDemoLyrics()
    private val demoStartMs = SystemClock.elapsedRealtime()

    private var webView: WebView? = null
    private var loopJob: Job? = null
    private var lyricsJob: Job? = null
    private var bridgeReady = false

    private var currentTrackId = ""
    private var currentLyrics = JSONObject().put("status", "idle").put("lines", JSONArray()).put("words", JSONArray())
    @Volatile
    private var latestThumbBytes: ByteArray? = null
    private var latestThumbTrackId = ""
    private var latestSnap: MediaTrackerService.TrackSnapshot? = null
    private var latestSnapAtMs: Long = 0L
    private var lastPushedDemoMode: Boolean? = null

    var demoMode: Boolean
        get() = prefs.getBoolean("demo_mode", false)
        set(v) = prefs.edit().putBoolean("demo_mode", v).apply()

    var theme: String
        get() = prefs.getString("theme", "monochrome") ?: "monochrome"
        set(v) = prefs.edit().putString("theme", v).apply()

    var fontFamily: String
        get() = prefs.getString("font_family", "cormorant") ?: "cormorant"
        set(v) = prefs.edit().putString("font_family", v).apply()

    var effectStyle: String
        get() = prefs.getString("effect_style", "shooting_star") ?: "shooting_star"
        set(v) = prefs.edit().putString("effect_style", v).apply()

    var displayMode: String
        get() = prefs.getString("display_mode", "word") ?: "word"
        set(v) = prefs.edit().putString("display_mode", v).apply()

    var starScale: Float
        get() = prefs.getFloat("star_scale", 1.0f)
        set(v) = prefs.edit().putFloat("star_scale", v).apply()

    var showClock: Boolean
        get() = prefs.getBoolean("show_clock", false)
        set(v) = prefs.edit().putBoolean("show_clock", v).apply()

    var showHud: Boolean
        get() = prefs.getBoolean("show_hud", true)
        set(v) = prefs.edit().putBoolean("show_hud", v).apply()

    var syncOffsetMs: Int
        get() = prefs.getInt("sync_offset_ms", 0)
        set(v) = prefs.edit().putInt("sync_offset_ms", v).apply()

    @SuppressLint("SetJavaScriptEnabled")
    fun attachWebView(wv: WebView) {
        webView = wv
        wv.setBackgroundColor(Color.BLACK)
        wv.settings.javaScriptEnabled = true
        wv.settings.domStorageEnabled = true
        wv.settings.mediaPlaybackRequiresUserGesture = false

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
            .build()

        val bridgeJs = context.assets.open("android_bridge.js").bufferedReader().readText()

        wv.addJavascriptInterface(object {
            @JavascriptInterface
            fun onReady() {
                mainHandler.post {
                    bridgeReady = true
                    pushInitialState()
                }
            }

            @JavascriptInterface
            fun onClientMessage(raw: String) {
                mainHandler.post { handleClientAction(raw) }
            }
        }, "AndroidBridge")

        wv.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                val uri = request?.url ?: return null
                val path = uri.path ?: ""
                if (path == "/api/thumbnail") {
                    val bytes = latestThumbBytes
                    if (bytes != null && bytes.isNotEmpty()) {
                        return WebResourceResponse("image/jpeg", null, ByteArrayInputStream(bytes))
                    }
                    return WebResourceResponse("text/plain", "utf-8", 404, "No thumbnail", emptyMap(), ByteArrayInputStream(ByteArray(0)))
                }
                if (path == "/index.html" || path == "/") {
                    return assetLoader.shouldInterceptRequest(uri.buildUpon().path("/assets/www/index.html").build())
                }
                if (path.startsWith("/static/")) {
                    val mapped = "/assets/www/" + path.removePrefix("/static/")
                    return assetLoader.shouldInterceptRequest(uri.buildUpon().path(mapped).build())
                }
                return assetLoader.shouldInterceptRequest(uri)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                view?.evaluateJavascript(bridgeJs, null)
            }
        }

        val url = "https://appassets.androidplatform.net/index.html" + if (isWallpaperMode) "?wallpaper=1" else ""
        wv.loadUrl(url)
    }

    fun startLoop() {
        audio.start()
        if (loopJob?.isActive == true) return
        loopJob = scope.launch {
            var lastPollMs = 0L
            while (isActive) {
                val now = SystemClock.elapsedRealtime()
                val curDemo = demoMode
                if (lastPushedDemoMode != null && lastPushedDemoMode != curDemo && bridgeReady) {
                    pushInitialState()
                }
                lastPushedDemoMode = curDemo

                if (!curDemo && now - lastPollMs >= 120L) {
                    lastPollMs = now
                    MediaTrackerService.requestRebindIfNeeded(context)
                    val snap = MediaTrackerService.pollActiveSession(context)
                    latestSnap = snap
                    latestSnapAtMs = now
                    latestThumbBytes = snap.thumbnailBytes
                    latestThumbTrackId = snap.trackId
                    handleTrackTransition(snap)
                }
                if (bridgeReady) {
                    pushJson(JSONObject().put("type", "tick").put("data", buildTickPayload()))
                }
                delay(33L)
            }
        }
    }

    fun stopLoop() {
        loopJob?.cancel()
        loopJob = null
        audio.stop()
    }

    fun destroy() {
        stopLoop()
        lyricsJob?.cancel()
        scope.cancel()
        webView = null
    }

    fun openSettingsDrawer() {
        pushJson(JSONObject().put("type", "open_settings"))
    }

    private fun handleTrackTransition(snap: MediaTrackerService.TrackSnapshot) {
        val tid = snap.trackId
        if (tid.isEmpty() && currentTrackId.isNotEmpty()) {
            currentTrackId = ""
            currentLyrics = JSONObject().put("status", "idle").put("lines", JSONArray()).put("words", JSONArray())
            lyricsJob?.cancel()
            pushJson(JSONObject().put("type", "lyrics").put("track_id", "").put("data", currentLyrics))
        } else if (tid.isNotEmpty() && tid != currentTrackId) {
            currentTrackId = tid
            currentLyrics = JSONObject().put("status", "loading").put("lines", JSONArray()).put("words", JSONArray())
            pushJson(JSONObject().put("type", "lyrics").put("track_id", tid).put("data", currentLyrics))
            lyricsJob?.cancel()
            lyricsJob = scope.launch {
                val fetched = LyricsEngine.fetchLyrics(snap.title, snap.artist, snap.album, snap.durationSec)
                if (tid == currentTrackId) {
                    currentLyrics = fetched
                    if (!demoMode) {
                        pushJson(JSONObject().put("type", "lyrics").put("track_id", tid).put("data", fetched))
                    }
                }
            }
        }
    }

    fun setDemoEnabled(enabled: Boolean) {
        demoMode = enabled
        pushInitialState()
    }

    private fun pushInitialState() {
        val lyr = if (demoMode) demoLyrics else currentLyrics
        val tid = if (demoMode) "demo::fox" else currentTrackId
        pushJson(JSONObject().put("type", "lyrics").put("track_id", tid).put("data", lyr))
        pushJson(JSONObject().put("type", "tick").put("data", buildTickPayload()))
    }

    private fun handleClientAction(raw: String) {
        val data = try { JSONObject(raw) } catch (_: Exception) { return }
        when (data.optString("action")) {
            "toggle_demo" -> {
                demoMode = if (data.has("enabled")) data.optBoolean("enabled") else !demoMode
                pushInitialState()
            }
            "set_theme" -> {
                val t = data.optString("theme", "monochrome")
                if (t in setOf("monochrome", "album_full", "album_lyrics", "album_cover")) {
                    theme = t
                    pushJson(JSONObject().put("type", "tick").put("data", buildTickPayload()))
                }
            }
            "set_font" -> {
                val f = data.optString("font_family", "cormorant")
                if (f in setOf("cormorant", "playfair", "sans", "mono")) {
                    fontFamily = f
                    pushJson(JSONObject().put("type", "tick").put("data", buildTickPayload()))
                }
            }
            "set_effect" -> {
                val ef = data.optString("effect_style", "shooting_star")
                if (ef in setOf("shooting_star", "constellation", "beat_pulse", "minimal_drift", "ascii_matrix")) {
                    effectStyle = ef
                    pushJson(JSONObject().put("type", "tick").put("data", buildTickPayload()))
                }
            }
            "set_display_mode" -> {
                val m = data.optString("display_mode", "word")
                if (m in setOf("word", "line")) {
                    displayMode = m
                    pushJson(JSONObject().put("type", "tick").put("data", buildTickPayload()))
                }
            }
            "set_star_scale" -> {
                starScale = data.optDouble("star_scale", 1.0).toFloat().coerceIn(0.5f, 2.5f)
                pushJson(JSONObject().put("type", "tick").put("data", buildTickPayload()))
            }
            "set_clock" -> {
                showClock = if (data.has("enabled")) data.optBoolean("enabled") else !showClock
                pushJson(JSONObject().put("type", "tick").put("data", buildTickPayload()))
            }
            "set_hud" -> {
                showHud = if (data.has("enabled")) data.optBoolean("enabled") else !showHud
                pushJson(JSONObject().put("type", "tick").put("data", buildTickPayload()))
            }
            "set_offset" -> {
                syncOffsetMs = data.optInt("offset_ms", 0)
                pushJson(JSONObject().put("type", "tick").put("data", buildTickPayload()))
            }
            "get_lyrics" -> {
                val lyr = if (demoMode) demoLyrics else currentLyrics
                val tid = if (demoMode) "demo::fox" else currentTrackId
                pushJson(JSONObject().put("type", "lyrics").put("track_id", tid).put("data", lyr))
            }
            "refetch_lyrics" -> {
                val snap = latestSnap
                if (!demoMode && snap != null && snap.trackId.isNotEmpty()) {
                    val tid = snap.trackId
                    currentLyrics = JSONObject().put("status", "loading").put("lines", JSONArray()).put("words", JSONArray())
                    pushJson(JSONObject().put("type", "lyrics").put("track_id", tid).put("data", currentLyrics))
                    lyricsJob?.cancel()
                    lyricsJob = scope.launch {
                        val fetched = LyricsEngine.fetchLyrics(snap.title, snap.artist, snap.album, snap.durationSec, bypassCache = true)
                        if (tid == currentTrackId) {
                            currentLyrics = fetched
                            if (!demoMode) {
                                pushJson(JSONObject().put("type", "lyrics").put("track_id", tid).put("data", fetched))
                            }
                        }
                    }
                }
            }
        }
    }

    private fun buildTickPayload(): JSONObject {
        val trackObj: JSONObject
        val lyrStatus: String
        val tid: String

        if (demoMode) {
            val pos = ((SystemClock.elapsedRealtime() - demoStartMs) / 1000.0) % 32.0
            trackObj = JSONObject().apply {
                put("track_id", "demo::fox")
                put("title", "Demo: Shooting Star Lyrics")
                put("artist", "Spotify Wallpaper Sync")
                put("album", "Android Live Preview")
                put("is_playing", true)
                put("position_sec", pos)
                put("duration_sec", 32.0)
                put("palette", PaletteExtractor.demoPalette())
                put("has_thumbnail", false)
            }
            lyrStatus = "synced"
            tid = "demo::fox"
        } else {
            val snap = latestSnap
            if (snap != null) {
                val extraSec = if (snap.isPlaying && latestSnapAtMs > 0L) {
                    (SystemClock.elapsedRealtime() - latestSnapAtMs) / 1000.0
                } else 0.0
                val estPos = if (snap.durationSec > 0.0) {
                    kotlin.math.min(snap.durationSec, snap.positionSec + extraSec)
                } else snap.positionSec
                trackObj = JSONObject().apply {
                    put("track_id", snap.trackId)
                    put("title", snap.title)
                    put("artist", snap.artist)
                    put("album", snap.album)
                    put("source_app", snap.sourceApp)
                    put("is_playing", snap.isPlaying)
                    put("position_sec", estPos)
                    put("duration_sec", snap.durationSec)
                    put("palette", snap.palette)
                    put("has_thumbnail", snap.thumbnailBytes != null && snap.trackId == latestThumbTrackId)
                }
            } else {
                trackObj = JSONObject().apply {
                    put("track_id", "")
                    put("title", "")
                    put("artist", "")
                    put("album", "")
                    put("is_playing", false)
                    put("position_sec", 0.0)
                    put("duration_sec", 0.0)
                    put("palette", PaletteExtractor.defaultPalette())
                    put("has_thumbnail", false)
                }
            }
            lyrStatus = currentLyrics.optString("status", "idle")
            tid = currentTrackId
        }

        return JSONObject().apply {
            put("track", trackObj)
            put("lyrics_status", lyrStatus)
            put("lyrics_track_id", tid)
            put("sync_offset_ms", syncOffsetMs)
            put("demo_mode", demoMode)
            put("wallpaper_attached", isWallpaperMode)
            put("theme", theme)
            put("font_family", fontFamily)
            put("effect_style", effectStyle)
            put("star_scale", starScale.toDouble())
            put("display_mode", displayMode)
            put("show_clock", showClock)
            put("show_hud", showHud)
            put("auto_pause_fullscreen", false)
            put("paused_for_fullscreen", false)
            put("run_on_startup", false)
            put("exclusive_wallpaper_mode", false)
            put("audio", audio.snapshot())
        }
    }

    private fun pushJson(obj: JSONObject) {
        val wv = webView ?: return
        val quoted = JSONObject.quote(obj.toString())
        wv.post {
            wv.evaluateJavascript("window.__androidPush && window.__androidPush($quoted);", null)
        }
    }
}
