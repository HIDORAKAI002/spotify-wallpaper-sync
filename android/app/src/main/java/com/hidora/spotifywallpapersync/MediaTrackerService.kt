package com.hidora.spotifywallpapersync

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.SystemClock
import android.provider.Settings
import android.service.notification.NotificationListenerService
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min

class MediaTrackerService : NotificationListenerService() {
    companion object {
        @Volatile
        var instance: MediaTrackerService? = null
            private set

        fun isNotificationAccessEnabled(context: Context): Boolean {
            val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
            val cn = ComponentName(context, MediaTrackerService::class.java).flattenToString()
            return flat.split(":").any { it.equals(cn, ignoreCase = true) }
        }

        private var lastRebindAttemptMs = 0L

        fun requestRebindIfNeeded(context: Context) {
            val now = SystemClock.elapsedRealtime()
            if (instance == null && now - lastRebindAttemptMs >= 5000 && isNotificationAccessEnabled(context)) {
                lastRebindAttemptMs = now
                try {
                    requestRebind(ComponentName(context, MediaTrackerService::class.java))
                } catch (_: Exception) {
                }
            }
        }

        private var currentController: MediaController? = null
        private var lastArtTrackId: String = ""
        private var lastArtAttemptMs = 0L
        private var cachedPalette: JSONObject = PaletteExtractor.defaultPalette()
        private var cachedThumbBytes: ByteArray? = null

        fun pollActiveSession(context: Context): TrackSnapshot {
            if (!isNotificationAccessEnabled(context)) {
                return emptySnapshot()
            }
            return try {
                val msm = context.getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager
                    ?: return emptySnapshot()
                val cn = ComponentName(context, MediaTrackerService::class.java)
                val controllers = msm.getActiveSessions(cn)
                if (controllers.isNullOrEmpty()) return emptySnapshot()

                val chosen = pickController(controllers) ?: return emptySnapshot()
                currentController = chosen
                val meta = chosen.metadata
                val pb = chosen.playbackState

                val title = (meta?.getString(MediaMetadata.METADATA_KEY_TITLE) ?: "").trim()
                val artist = (meta?.getString(MediaMetadata.METADATA_KEY_ARTIST)
                    ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST) ?: "").trim()
                val album = (meta?.getString(MediaMetadata.METADATA_KEY_ALBUM) ?: "").trim()
                val durationMs = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
                val durationSec = max(0.0, durationMs / 1000.0)

                val isPlaying = pb?.state == PlaybackState.STATE_PLAYING
                var posSec = max(0.0, (pb?.position ?: 0L) / 1000.0)
                if (isPlaying && pb != null && pb.lastPositionUpdateTime > 0L) {
                    val deltaSec = max(0.0, (SystemClock.elapsedRealtime() - pb.lastPositionUpdateTime) / 1000.0)
                    val speed = if (pb.playbackSpeed > 0f) pb.playbackSpeed.toDouble() else 1.0
                    posSec += deltaSec * speed
                }
                if (durationSec > 0.0) posSec = min(durationSec, posSec)

                val trackId = if (title.isNotEmpty()) "${artist.lowercase()}::${title.lowercase()}" else ""
                val now = SystemClock.elapsedRealtime()
                if (trackId != lastArtTrackId || (trackId.isNotEmpty() && cachedThumbBytes == null && now - lastArtAttemptMs >= 1500)) {
                    lastArtTrackId = trackId
                    lastArtAttemptMs = now
                    val art: Bitmap? = meta?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
                        ?: meta?.getBitmap(MediaMetadata.METADATA_KEY_ART)
                        ?: meta?.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
                    cachedPalette = PaletteExtractor.extract(art)
                    cachedThumbBytes = art?.let { src ->
                        val maxSide = max(src.width, src.height)
                        val scaled = if (maxSide > 512) {
                            val s = 512.0f / maxSide.toFloat()
                            Bitmap.createScaledBitmap(src, max(1, (src.width * s).toInt()), max(1, (src.height * s).toInt()), true)
                        } else src
                        ByteArrayOutputStream().use { out ->
                            scaled.compress(Bitmap.CompressFormat.JPEG, 85, out)
                            out.toByteArray()
                        }
                    }
                }

                TrackSnapshot(
                    trackId = trackId,
                    title = title,
                    artist = artist,
                    album = album,
                    sourceApp = chosen.packageName ?: "",
                    isPlaying = isPlaying,
                    positionSec = posSec,
                    durationSec = durationSec,
                    palette = cachedPalette,
                    thumbnailBytes = cachedThumbBytes
                )
            } catch (_: Exception) {
                emptySnapshot()
            }
        }

        private fun pickController(list: List<MediaController>): MediaController? {
            for (c in list) {
                if (c.packageName.contains("spotify", ignoreCase = true) &&
                    c.playbackState?.state == PlaybackState.STATE_PLAYING
                ) return c
            }
            for (c in list) {
                if (c.playbackState?.state == PlaybackState.STATE_PLAYING) return c
            }
            return list.firstOrNull { it.packageName.contains("spotify", ignoreCase = true) } ?: list.firstOrNull()
        }

        fun playbackCapabilities(): JSONObject {
            val actions = currentController?.playbackState?.actions ?: 0L
            fun supports(flag: Long) = actions and flag != 0L
            return JSONObject().apply {
                put("play", supports(PlaybackState.ACTION_PLAY))
                put("pause", supports(PlaybackState.ACTION_PAUSE))
                put("toggle", supports(PlaybackState.ACTION_PLAY_PAUSE))
                put("next", supports(PlaybackState.ACTION_SKIP_TO_NEXT))
                put("previous", supports(PlaybackState.ACTION_SKIP_TO_PREVIOUS))
            }
        }

        fun control(command: String): JSONObject {
            val controller = currentController
            val allowed = playbackCapabilities().optBoolean(command, false)
            if (controller == null || !allowed) return JSONObject().put("ok", false).put("error", "Playback command unavailable")
            return try {
                val controls = controller.transportControls
                when (command) {
                    "play" -> controls.play()
                    "pause" -> controls.pause()
                    "toggle" -> if (controller.playbackState?.state == PlaybackState.STATE_PLAYING) controls.pause() else controls.play()
                    "next" -> controls.skipToNext()
                    "previous" -> controls.skipToPrevious()
                    else -> return JSONObject().put("ok", false).put("error", "Unknown command")
                }
                JSONObject().put("ok", true)
            } catch (_: Exception) {
                JSONObject().put("ok", false).put("error", "Media application rejected command")
            }
        }

        private fun emptySnapshot(): TrackSnapshot {
            currentController = null
            lastArtTrackId = ""
            cachedThumbBytes = null
            cachedPalette = PaletteExtractor.defaultPalette()
            return TrackSnapshot(
            trackId = "",
            title = "",
            artist = "",
            album = "",
            sourceApp = "",
            isPlaying = false,
            positionSec = 0.0,
            durationSec = 0.0,
            palette = PaletteExtractor.defaultPalette(),
            thumbnailBytes = null
            )
        }
    }

    data class TrackSnapshot(
        val trackId: String,
        val title: String,
        val artist: String,
        val album: String,
        val sourceApp: String,
        val isPlaying: Boolean,
        val positionSec: Double,
        val durationSec: Double,
        val palette: JSONObject,
        val thumbnailBytes: ByteArray?
    )

    private var lastArtTrackIdIgnore: String = ""

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        if (instance === this) instance = null
    }
}
