package com.hidora.spotifywallpapersync

import android.Manifest
import android.app.WallpaperManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.webkit.WebView
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var webHost: WallpaperWebHost
    private lateinit var btnDemo: Button

    private val audioPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) webHost.startLoop()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this)
        webView = WebView(this)
        root.addView(webView, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))

        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(16, 16, 16, 32)
        }

        btnDemo = Button(this).apply {
            text = "Demo"
            setOnClickListener {
                webHost.setDemoEnabled(!webHost.demoMode)
                text = if (webHost.demoMode) "Demo: ON" else "Demo: OFF"
            }
        }
        val btnNotif = Button(this).apply {
            text = "Media Access"
            setOnClickListener {
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            }
        }
        val btnSet = Button(this).apply {
            text = "Set Wallpaper"
            setOnClickListener {
                val intent = Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER).apply {
                    putExtra(
                        WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT,
                        ComponentName(this@MainActivity, LyricsWallpaperService::class.java)
                    )
                }
                startActivity(intent)
            }
        }

        bar.addView(btnDemo)
        bar.addView(btnNotif)
        bar.addView(btnSet)

        root.addView(bar, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM
        ))
        setContentView(root)

        webHost = WallpaperWebHost(this, isWallpaperMode = false)
        // Enable Demo Mode by default on first launch if Notification Access is not yet granted
        if (!MediaTrackerService.isNotificationAccessEnabled(this)) {
            webHost.demoMode = true
        }
        btnDemo.text = if (webHost.demoMode) "Demo: ON" else "Demo: OFF"

        webHost.attachWebView(webView)
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            audioPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    override fun onResume() {
        super.onResume()
        if (MediaTrackerService.isNotificationAccessEnabled(this)) {
            MediaTrackerService.requestRebindIfNeeded(this)
            if (webHost.demoMode) {
                webHost.setDemoEnabled(false)
            }
        }
        btnDemo.text = if (webHost.demoMode) "Demo: ON" else "Demo: OFF"
        webHost.startLoop()
    }

    override fun onPause() {
        super.onPause()
        webHost.stopLoop()
    }

    override fun onDestroy() {
        webHost.destroy()
        webView.destroy()
        super.onDestroy()
    }
}
