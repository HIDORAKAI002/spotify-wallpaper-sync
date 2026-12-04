package com.hidora.spotifywallpapersync

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

object LyricsEngine {
    private val lineTagRe = Regex("""\[(\d+):(\d+(?:\.\d+)?)\]""")
    private val wordTagRe = Regex("""<(\d+):(\d+(?:\.\d+)?)>\s*([^<]+)""")
    private val stripWordTagsRe = Regex("""<\d+:\d+(?:\.\d+)?>\s*""")
    private val cache = ConcurrentHashMap<String, JSONObject>()

    fun buildDemoLyrics(): JSONObject {
        val demoLrc = """
            [00:00.50] The fox jumped over the neon fence
            [00:04.20] Shooting stars trace every single word
            [00:08.00] Bass drops ripple through the midnight sky
            [00:11.80] Follow the comet as the rhythm climbs
            [00:15.60] Glowing constellations across your screen
            [00:19.40] Every beat ignites a brand new spark
            [00:23.20] Dancing in the static of the stereo light
            [00:27.00] Play any track on Spotify to sync live
        """.trimIndent()
        val parsed = parseLrcToEvents(demoLrc, 32.0)
        parsed.put("status", "synced")
        return parsed
    }

    fun parseLrcToEvents(syncedLrc: String, durationSec: Double = 210.0): JSONObject {
        val rawLines = mutableListOf<Pair<Double, String>>()
        for (raw in syncedLrc.lines()) {
            val line = raw.trim()
            val tags = lineTagRe.findAll(line).toList()
            if (tags.isEmpty()) continue
            val body = lineTagRe.replace(line, "").trim()
            for (m in tags) {
                val mins = m.groupValues[1].toIntOrNull() ?: 0
                val secs = m.groupValues[2].toDoubleOrNull() ?: 0.0
                rawLines.add(mins * 60.0 + secs to body)
            }
        }
        rawLines.sortBy { it.first }
        val linesArr = JSONArray()
        val wordsArr = JSONArray()
        if (rawLines.isEmpty()) {
            return JSONObject().put("lines", linesArr).put("words", wordsArr)
        }

        for (idx in rawLines.indices) {
            val (startT, body) = rawLines[idx]
            if (body.isEmpty()) continue
            val nextT = if (idx + 1 < rawLines.size) rawLines[idx + 1].first else max(durationSec, startT + 4.0)
            val plainBody = stripWordTagsRe.replace(body, "").trim()
            val gap = max(0.4, nextT - startT)
            val activeDur = min(gap * 0.88, max(1.1, plainBody.length * 0.068 + 0.35))
            val endT = startT + activeDur

            val wordMatches = wordTagRe.findAll(body).mapNotNull {
                val txt = it.groupValues[3].trim()
                if (txt.isEmpty()) null else Triple(it.groupValues[1].toInt(), it.groupValues[2].toDouble(), txt)
            }.toList()

            if (wordMatches.isNotEmpty()) {
                val lineIdx = linesArr.length()
                val cleanText = wordMatches.joinToString(" ") { it.third }
                val lastWt = wordMatches.last().first * 60.0 + wordMatches.last().second
                val lineEnd = max(endT, lastWt + 0.35)
                linesArr.put(JSONObject().apply {
                    put("idx", lineIdx)
                    put("start", (startT * 1000).roundToInt() / 1000.0)
                    put("end", (lineEnd * 1000).roundToInt() / 1000.0)
                    put("text", cleanText)
                })
                for (wIdx in wordMatches.indices) {
                    val (wm, ws, wtxt) = wordMatches[wIdx]
                    val wt = wm * 60.0 + ws
                    val wnext = if (wIdx + 1 < wordMatches.size) {
                        wordMatches[wIdx + 1].first * 60.0 + wordMatches[wIdx + 1].second
                    } else lineEnd
                    wordsArr.put(JSONObject().apply {
                        put("id", "$lineIdx-$wIdx")
                        put("text", wtxt)
                        put("start", (wt * 1000).roundToInt() / 1000.0)
                        put("end", (max(wt + 0.25, wnext) * 1000).roundToInt() / 1000.0)
                        put("line_idx", lineIdx)
                        put("word_idx", wIdx)
                        put("line_len", wordMatches.size)
                    })
                }
            } else {
                val lineIdx = linesArr.length()
                linesArr.put(JSONObject().apply {
                    put("idx", lineIdx)
                    put("start", (startT * 1000).roundToInt() / 1000.0)
                    put("end", (endT * 1000).roundToInt() / 1000.0)
                    put("text", body)
                })
                val tokens = body.split(Regex("\\s+")).filter { it.isNotBlank() }
                if (tokens.isEmpty()) continue
                val speakW = mutableListOf<Double>()
                val breathW = mutableListOf<Double>()
                for (tok in tokens) {
                    val cleanLen = tok.replace(Regex("[^\\w]"), "").length
                    speakW.add(max(2.0, cleanLen + 1.2))
                    when {
                        tok.endsWith("...") || tok.endsWith(".") || tok.endsWith("!") || tok.endsWith("?") -> breathW.add(4.8)
                        tok.endsWith(",") || tok.endsWith(";") || tok.endsWith(":") || tok.endsWith("—") || tok.endsWith("-") -> breathW.add(2.8)
                        else -> breathW.add(0.4)
                    }
                }
                val totalW = speakW.sum() + breathW.sum()
                var cursor = startT
                for (wIdx in tokens.indices) {
                    val wdur = (speakW[wIdx] / totalW) * activeDur
                    val pause = (breathW[wIdx] / totalW) * activeDur
                    wordsArr.put(JSONObject().apply {
                        put("id", "$lineIdx-$wIdx")
                        put("text", tokens[wIdx])
                        put("start", (cursor * 1000).roundToInt() / 1000.0)
                        put("end", ((cursor + max(0.18, wdur)) * 1000).roundToInt() / 1000.0)
                        put("line_idx", lineIdx)
                        put("word_idx", wIdx)
                        put("line_len", tokens.size)
                    })
                    cursor += wdur + pause
                }
            }
        }
        return JSONObject().put("lines", linesArr).put("words", wordsArr)
    }

    private fun buildEstimatedFromPlain(plainLrc: String, durationSec: Double): JSONObject {
        val rawLines = plainLrc.lines().map { it.trim() }.filter { it.isNotEmpty() }
        if (rawLines.isEmpty()) {
            return JSONObject().put("status", "missing").put("lines", JSONArray()).put("words", JSONArray())
        }
        val total = if (durationSec > 15.0) durationSec else 180.0
        val usable = max(12.0, total - 12.0)
        val step = usable / rawLines.size
        val synthetic = StringBuilder()
        for (idx in rawLines.indices) {
            val t = 6.0 + idx * step
            val mins = (t / 60.0).toInt()
            val secs = t - mins * 60.0
            synthetic.append(String.format(java.util.Locale.US, "[%02d:%05.2f] %s\n", mins, secs, rawLines[idx]))
        }
        return parseLrcToEvents(synthetic.toString(), total).apply {
            put("status", "estimated")
        }
    }

    private fun cleanQuery(text: String): String {
        return text
            .replace(Regex("\\(.*?\\)|\\[.*?\\]"), "")
            .replace(Regex("\\s*-\\s*(remastered|radio edit|live|single version|feat\\..*).*", RegexOption.IGNORE_CASE), "")
            .trim()
    }

    private fun httpGetJson(urlStr: String): String? {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            connectTimeout = 6000
            readTimeout = 8000
            setRequestProperty("User-Agent", "SpotifyWallpaperSync-Android/1.0")
        }
        return try {
            if (conn.responseCode == 200) conn.inputStream.bufferedReader().readText() else null
        } finally {
            conn.disconnect()
        }
    }

    suspend fun fetchLyrics(
        title: String,
        artist: String,
        album: String = "",
        durationSec: Double = 0.0,
        bypassCache: Boolean = false
    ): JSONObject = withContext(Dispatchers.IO) {
        val key = "${artist.trim().lowercase()}::${title.trim().lowercase()}"
        if (title.isBlank()) return@withContext JSONObject().put("status", "idle").put("lines", JSONArray()).put("words", JSONArray())
        if (!bypassCache && cache.containsKey(key)) return@withContext cache[key]!!

        var syncedLrc: String? = null
        var plainLrc: String? = null

        try {
            val enc = { s: String -> URLEncoder.encode(s, "UTF-8") }
            val sb = StringBuilder("https://lrclib.net/api/get?track_name=${enc(title.trim())}&artist_name=${enc(artist.trim())}")
            if (album.isNotBlank()) sb.append("&album_name=${enc(album.trim())}")
            if (durationSec > 10.0) sb.append("&duration=${durationSec.roundToInt()}")
            httpGetJson(sb.toString())?.let { body ->
                val obj = JSONObject(body)
                syncedLrc = obj.optString("syncedLyrics", "").ifBlank { null }
                plainLrc = obj.optString("plainLyrics", "").ifBlank { null }
            }

            if (syncedLrc == null) {
                val qt = cleanQuery(title).ifBlank { title.trim() }
                val qa = cleanQuery(artist).split(",").first().trim().ifBlank { artist.trim() }
                httpGetJson("https://lrclib.net/api/search?track_name=${enc(qt)}&artist_name=${enc(qa)}")?.let { body ->
                    val arr = JSONArray(body)
                    for (i in 0 until arr.length()) {
                        val item = arr.getJSONObject(i)
                        val s = item.optString("syncedLyrics", "")
                        if (s.isNotBlank()) {
                            syncedLrc = s
                            break
                        }
                        if (plainLrc == null) {
                            plainLrc = item.optString("plainLyrics", "").ifBlank { null }
                        }
                    }
                }
            }
        } catch (_: Exception) {
        }

        val result = when {
            syncedLrc != null -> parseLrcToEvents(syncedLrc!!, if (durationSec > 0) durationSec else 210.0).apply {
                put("status", "synced")
            }
            plainLrc != null -> buildEstimatedFromPlain(plainLrc!!, durationSec)
            else -> JSONObject().put("status", "missing").put("lines", JSONArray()).put("words", JSONArray())
        }
        if (result.optString("status") != "missing") {
            cache[key] = result
        }
        return@withContext result
    }
}
