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
import android.widget.LinearLayout
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var webHost: WallpaperWebHost
    private lateinit var btnDemo: Button
    private var hadMediaAccess = false

    private val audioPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) webHost.startLoop()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(android.graphics.Color.parseColor("#06060a"))
        }
        webView = WebView(this)
        root.addView(webView, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            0,
            1f
        ))

        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(12, 8, 12, 16)
        }

        btnDemo = Button(this).apply {
            text = "Demo"
            setOnClickListener {
                webHost.setDemoEnabled(!webHost.demoMode)
                text = if (webHost.demoMode) "Demo: ON" else "Demo: OFF"
            }
        }
        val btnSettings = Button(this).apply {
            text = "Settings"
            setOnClickListener {
                webHost.openSettingsDrawer()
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
        bar.addView(btnSettings)
        bar.addView(btnNotif)
        bar.addView(btnSet)

        root.addView(bar, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ))
        setContentView(root)

        webHost = WallpaperWebHost(this, isWallpaperMode = false)
        // Enable Demo Mode by default on first launch if Notification Access is not yet granted
        hadMediaAccess = MediaTrackerService.isNotificationAccessEnabled(this)
        if (!hadMediaAccess && !getPreferences(MODE_PRIVATE).contains("demo_initialized")) {
            webHost.demoMode = true
            getPreferences(MODE_PRIVATE).edit().putBoolean("demo_initialized", true).apply()
        }
        btnDemo.text = if (webHost.demoMode) "Demo: ON" else "Demo: OFF"

        webHost.attachWebView(webView)
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            audioPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    override fun onResume() {
        super.onResume()
        val hasMediaAccess = MediaTrackerService.isNotificationAccessEnabled(this)
        if (hasMediaAccess) {
            MediaTrackerService.requestRebindIfNeeded(this)
            if (!hadMediaAccess && webHost.demoMode) webHost.setDemoEnabled(false)
        }
        hadMediaAccess = hasMediaAccess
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
