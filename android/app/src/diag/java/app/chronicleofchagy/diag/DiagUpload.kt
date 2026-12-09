package app.chronicleofchagy.diag

import android.content.Context
import android.os.Build
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Test builds only: sends a crash report to the game's site (/api/diag/report, kept 3 days), so
 * the developer can read it even when the app dies before any screen opens. Technical data only.
 * Waits at most a few seconds and never throws.
 */
object DiagUpload {
    private const val URL_REPORT = "https://yawazoneera.netlify.app/api/diag/report"

    fun send(c: Context, text: String, waitMs: Long = 3500) {
        val body = JSONObject()
            .put("pkg", c.packageName)
            .put("device", "${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
            .put("text", text.take(90_000))
            .toString()
        val t = Thread {
            runCatching {
                val conn = URL(URL_REPORT).openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.connectTimeout = 2500
                conn.readTimeout = 2500
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.outputStream.use { it.write(body.toByteArray()) }
                conn.responseCode
                conn.disconnect()
            }
        }
        t.isDaemon = true
        t.start()
        runCatching { t.join(waitMs) }
    }
}
