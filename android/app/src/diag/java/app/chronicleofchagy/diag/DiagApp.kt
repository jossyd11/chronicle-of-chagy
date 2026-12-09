package app.chronicleofchagy.diag

import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationExitInfo
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Process
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import kotlin.system.exitProcess

/**
 * Test builds only (debug and staging; never release): if the app stops, the next screen shows
 * why, so a tester can copy or share the report.
 * - Java/Kotlin crashes: caught here, written to a file, and shown at once in CrashReportActivity
 *   (its own process, so it opens even when the game's process is broken).
 * - Native crashes and freezes (Android 11+): read from Android's own exit records on the next
 *   launch and shown the same way.
 */
class DiagApp : Application() {
    override fun onCreate() {
        super.onCreate()
        if (isCrashProcess()) return
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            try {
                val sw = StringWriter()
                error.printStackTrace(PrintWriter(sw))
                val report = header(this) + "Thread: ${thread.name}\n\n" + sw.toString()
                reportFile(this).writeText(report)
                startActivity(Intent(this, CrashReportActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
            } catch (_: Throwable) {
                previous?.uncaughtException(thread, error)
                return@setDefaultUncaughtExceptionHandler
            }
            Process.killProcess(Process.myPid())
            exitProcess(10)
        }
        checkLastExit()
    }

    /** A native crash or freeze last time: Android kept the reason; show it once. */
    private fun checkLastExit() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        try {
            val am = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val last = am.getHistoricalProcessExitReasons(packageName, 0, 1).firstOrNull() ?: return
            val kinds = mapOf(ApplicationExitInfo.REASON_CRASH_NATIVE to "native crash", ApplicationExitInfo.REASON_ANR to "app not responding", ApplicationExitInfo.REASON_INITIALIZATION_FAILURE to "start-up failure")
            val kind = kinds[last.reason] ?: return
            val prefs = getSharedPreferences("diag", MODE_PRIVATE)
            if (prefs.getLong("shown", 0) == last.timestamp) return
            prefs.edit().putLong("shown", last.timestamp).apply()
            val trace = try {
                last.traceInputStream?.bufferedReader()?.use { it.readText().take(60_000) }
            } catch (_: Throwable) {
                null
            }
            val report = header(this) + "Last exit: $kind (${last.description ?: "no description"})\nProcess: ${last.processName}\n\n" + (trace ?: "Android did not keep a trace for this exit.")
            reportFile(this).writeText(report)
            startActivity(Intent(this, CrashReportActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Throwable) {
            // diagnostics must never break the app
        }
    }

    private fun isCrashProcess(): Boolean =
        if (Build.VERSION.SDK_INT >= 28) getProcessName().endsWith(":crash") else false

    companion object {
        fun reportFile(c: Context): File = File(c.filesDir, "last-crash.txt")

        fun header(c: Context): String {
            val pi = try {
                c.packageManager.getPackageInfo(c.packageName, 0)
            } catch (_: Throwable) {
                null
            }
            return "Chronicle of CHAGY test build ${pi?.versionName ?: "?"} (${c.packageName})\n" +
                "Device: ${Build.MANUFACTURER} ${Build.MODEL}\n" +
                "Android: ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})\n" +
                "ABI: ${Build.SUPPORTED_ABIS.joinToString()}\n" +
                "Time: ${java.util.Date()}\n\n"
        }
    }
}
