package com.hidora.spotifywallpapersync

import android.graphics.Bitmap
import android.graphics.Color
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

object PaletteExtractor {
    fun defaultPalette(): JSONObject = JSONObject().apply {
        put("bg", "#06060a")
        put("fg", "#f0f0f5")
        put("lyrics", "#ffffff")
        put("accent", "#ffffff")
        put("rgb", JSONArray(listOf(255, 255, 255)))
    }

    fun demoPalette(): JSONObject = JSONObject().apply {
        put("bg", "#0b091a")
        put("fg", "#ebe8ff")
        put("lyrics", "#a992ff")
        put("accent", "#7c5cff")
        put("rgb", JSONArray(listOf(169, 146, 255)))
    }

    private fun hslToHex(h: Float, s: Float, l: Float): String {
        val rgb = Color.HSVToColor(floatArrayOf((h % 360f + 360f) % 360f, s.coerceIn(0f, 1f), l.coerceIn(0f, 1f)))
        return String.format("#%02x%02x%02x", Color.red(rgb), Color.green(rgb), Color.blue(rgb))
    }

    fun extract(bitmap: Bitmap?): JSONObject {
        if (bitmap == null) return defaultPalette()
        return try {
            val scaled = Bitmap.createScaledBitmap(bitmap, 24, 24, true)
            val buckets = HashMap<Int, Int>()
            for (y in 0 until scaled.height) {
                for (x in 0 until scaled.width) {
                    val px = scaled.getPixel(x, y)
                    val qr = (Color.red(px) shr 4) shl 4
                    val qg = (Color.green(px) shr 4) shl 4
                    val qb = (Color.blue(px) shr 4) shl 4
                    val key = Color.rgb(qr, qg, qb)
                    buckets[key] = (buckets[key] ?: 0) + 1
                }
            }
            if (buckets.isEmpty()) return defaultPalette()

            val sorted = buckets.entries.sortedByDescending { it.value }
            val domColor = sorted.first().key
            val domHsl = FloatArray(3)
            Color.colorToHSV(domColor, domHsl)

            var bestColor = domColor
            var bestScore = -1f
            val tmp = FloatArray(3)
            for ((col, _) in sorted.take(12)) {
                Color.colorToHSV(col, tmp)
                val sat = tmp[1]
                val valB = tmp[2]
                val score = sat * (0.4f + 0.6f * (1f - abs(valB - 0.65f)))
                if (score > bestScore) {
                    bestScore = score
                    bestColor = col
                }
            }
            val vibHsv = FloatArray(3)
            Color.colorToHSV(bestColor, vibHsv)
            val vibH = vibHsv[0]
            val vibS = vibHsv[1]

            val bgS = if (domHsl[1] > 0.08f) min(0.65f, max(0.20f, domHsl[1])) else 0f
            val bgHex = hslToHex(domHsl[0], bgS, 0.14f)
            val fgHex = hslToHex(vibH, min(0.35f, vibS * 0.45f), 0.94f)
            val lyrS = if (vibS > 0.08f) min(0.95f, max(0.50f, vibS)) else 0f
            val lyrHex = hslToHex(vibH, lyrS, 0.92f)
            val accHex = hslToHex(vibH, lyrS, 0.85f)
            val rgbInt = Color.HSVToColor(floatArrayOf(vibH, lyrS, 0.90f))

            JSONObject().apply {
                put("bg", bgHex)
                put("fg", fgHex)
                put("lyrics", lyrHex)
                put("accent", accHex)
                put("rgb", JSONArray(listOf(Color.red(rgbInt), Color.green(rgbInt), Color.blue(rgbInt))))
            }
        } catch (_: Exception) {
            defaultPalette()
        }
    }
}
