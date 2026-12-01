package com.hidora.spotifywallpapersync

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.audiofx.Visualizer
import androidx.core.content.ContextCompat
import org.json.JSONObject
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.sqrt

class AudioAnalyzer(private val context: Context) {
    private var visualizer: Visualizer? = null
    @Volatile var running = false
        private set

    @Volatile var bass = 0.0
    @Volatile var mids = 0.0
    @Volatile var highs = 0.0
    @Volatile var energy = 0.0
    @Volatile var tone = 0.5
    @Volatile var beat = false
    @Volatile var beatStrength = 0.0

    private val history = DoubleArray(26)
    private var hidx = 0
    private var lastBeatMs = 0L

    fun start() {
        if (running) return
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            return
        }
        try {
            val size = Visualizer.getCaptureSizeRange()[1].coerceAtMost(1024)
            val vis = Visualizer(0).apply {
                captureSize = size
                setDataCaptureListener(object : Visualizer.OnDataCaptureListener {
                    override fun onWaveFormDataCapture(v: Visualizer?, waveform: ByteArray?, samplingRate: Int) {}
                    override fun onFftDataCapture(v: Visualizer?, fft: ByteArray?, samplingRate: Int) {
                        if (fft != null) processFft(fft, samplingRate / 1000.0)
                    }
                }, Visualizer.getMaxCaptureRate() / 2, false, true)
                enabled = true
            }
            visualizer = vis
            running = true
        } catch (_: Exception) {
            running = false
        }
    }

    fun stop() {
        running = false
        try {
            visualizer?.enabled = false
            visualizer?.release()
        } catch (_: Exception) {
        }
        visualizer = null
    }

    private fun processFft(fft: ByteArray, sampleRateHz: Double) {
        val n = fft.size / 2
        if (n < 8) return
        var bSum = 0.0; var bCnt = 0
        var mSum = 0.0; var mCnt = 0
        var hSum = 0.0; var hCnt = 0
        var weightedFreq = 0.0
        var totalMag = 0.0

        for (k in 1 until n) {
            val re = fft[2 * k].toDouble()
            val im = fft[2 * k + 1].toDouble()
            val mag = hypot(re, im) / 128.0
            val freq = (k * sampleRateHz) / (2.0 * n)
            when {
                freq in 25.0..250.0 -> { bSum += mag * mag; bCnt++ }
                freq > 250.0 && freq < 2200.0 -> { mSum += mag * mag; mCnt++ }
                freq >= 2200.0 && freq < 12000.0 -> { hSum += mag * mag; hCnt++ }
            }
            weightedFreq += freq * mag
            totalMag += mag
        }

        val b = if (bCnt > 0) (sqrt(bSum / bCnt) * 2.4).coerceIn(0.0, 1.0) else 0.0
        val m = if (mCnt > 0) (sqrt(mSum / mCnt) * 3.0).coerceIn(0.0, 1.0) else 0.0
        val h = if (hCnt > 0) (sqrt(hSum / hCnt) * 4.2).coerceIn(0.0, 1.0) else 0.0

        bass = bass * 0.45 + b * 0.55
        mids = mids * 0.50 + m * 0.50
        highs = highs * 0.50 + h * 0.50
        energy = (bass * 0.5 + mids * 0.3 + highs * 0.2).coerceIn(0.0, 1.0)

        if (totalMag > 1e-4) {
            val centroid = weightedFreq / totalMag
            val normTone = ((centroid - 250.0) / 3200.0).coerceIn(0.0, 1.0)
            tone = tone * 0.92 + normTone * 0.08
        }

        val avgB = history.average() + 0.03
        history[hidx] = b
        hidx = (hidx + 1) % history.size

        val now = System.currentTimeMillis()
        if (b > avgB * 1.38 && b > 0.18 && (now - lastBeatMs) > 180L) {
            beat = true
            beatStrength = min(1.0, b)
            lastBeatMs = now
        } else if ((now - lastBeatMs) > 90L) {
            beat = false
            beatStrength *= 0.85
        }
    }

    fun snapshot(): JSONObject = JSONObject().apply {
        put("running", running)
        put("bass", bass)
        put("mids", mids)
        put("highs", highs)
        put("energy", energy)
        put("tone", tone)
        put("beat", beat)
        put("beat_strength", beatStrength)
    }
}
