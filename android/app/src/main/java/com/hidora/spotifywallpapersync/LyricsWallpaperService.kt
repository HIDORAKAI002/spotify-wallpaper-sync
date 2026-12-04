package com.hidora.spotifywallpapersync

import android.app.Presentation
import android.content.Context
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.os.Bundle
import android.service.wallpaper.WallpaperService
import android.view.SurfaceHolder
import android.webkit.WebView

class LyricsWallpaperService : WallpaperService() {
    override fun onCreateEngine(): Engine = LyricsEngineImpl()

    inner class LyricsEngineImpl : Engine() {
        private var virtualDisplay: VirtualDisplay? = null
        private var presentation: WallpaperPresentation? = null
        private var webHost: WallpaperWebHost? = null

        override fun onSurfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
            super.onSurfaceChanged(holder, format, width, height)
            teardownPresentation()
            if (width <= 0 || height <= 0) return

            val dm = getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
            val density = resources.displayMetrics.densityDpi
            virtualDisplay = dm.createVirtualDisplay(
                "SWSWallpaperDisplay",
                width,
                height,
                density,
                holder.surface,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY
            )
            val display = virtualDisplay?.display ?: return
            webHost = WallpaperWebHost(applicationContext, isWallpaperMode = true)
            presentation = WallpaperPresentation(applicationContext, display, webHost!!).also {
                it.show()
            }
            if (isVisible) webHost?.startLoop()
        }

        override fun onVisibilityChanged(visible: Boolean) {
            super.onVisibilityChanged(visible)
            if (visible) webHost?.startLoop() else webHost?.stopLoop()
        }

        override fun onSurfaceDestroyed(holder: SurfaceHolder) {
            super.onSurfaceDestroyed(holder)
            teardownPresentation()
        }

        override fun onDestroy() {
            super.onDestroy()
            teardownPresentation()
        }

        private fun teardownPresentation() {
            webHost?.destroy()
            webHost = null
            presentation?.dismiss()
            presentation = null
            virtualDisplay?.release()
            virtualDisplay = null
        }
    }

    private class WallpaperPresentation(
        context: Context,
        display: android.view.Display,
        private val webHost: WallpaperWebHost
    ) : Presentation(context, display) {
        private var webView: WebView? = null

        override fun onCreate(savedInstanceState: Bundle?) {
            super.onCreate(savedInstanceState)
            val wv = WebView(context)
            webView = wv
            setContentView(wv)
            webHost.attachWebView(wv)
        }

        override fun onStop() {
            webView?.destroy()
            webView = null
            super.onStop()
        }
    }
}
