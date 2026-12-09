package app.chronicleofchagy.diag

import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationExitInfo
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Process
import android.webkit.WebView
import app.chronicleofchagy.BootHooks
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import kotlin.system.exitProcess

/**
 * Test builds only (debug and staging; never release): if the app stops, the next screen shows
 * why, so a tester can copy or share the report.
 *
 * - The crash handler is installed in attachBaseContext, before any library start-up code runs.
 * - Every run records start-up steps and the game's last console lines (BootHooks) in a file.
 * - On the next launch, if Android says the last run ended abnormally (Android 11+), or a Java
 *   crash was caught, the report opens in its own process with the steps, the exit reason and
 *   any trace Android kept.
 */
class DiagApp : Application() {
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(base)
        if (isCrashProcess()) return
        // the previous run's steps become "last run"; this run starts a fresh log
        runCatching {
            val log = stepsFile(this)
            if (log.exists()) log.copyTo(lastStepsFile(this), overwrite = true)
            log.writeText("")
        }
        BootHooks.listener = Recorder(this)
        BootHooks.stage("app: attach")
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching {
                val sw = StringWriter()
                error.printStackTrace(PrintWriter(sw))
                crashFile(this).writeText("Thread: ${thread.name}\n\n$sw")
                BootHooks.stage("CRASH: ${error.javaClass.name}: ${error.message}")
            }
            runCatching {
                startActivity(Intent(this, CrashReportActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK).putExtra(CrashReportActivity.EXTRA_NOW, true))
            }
            if (previous != null && error is OutOfMemoryError) previous.uncaughtException(thread, error)
            Process.killProcess(Process.myPid())
            exitProcess(10)
        }
    }

    override fun onCreate() {
        super.onCreate()
        if (isCrashProcess()) return
        BootHooks.stage("app: created")
        runCatching { checkLastRun() }
    }

    /** Shows the report for the last run once, if it ended badly. */
    private fun checkLastRun() {
        val prefs = getSharedPreferences("diag", MODE_PRIVATE)
        var exitText: String? = null
        var abnormal = crashFile(this).exists()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val am = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val last = am.getHistoricalProcessExitReasons(packageName, 0, 5).firstOrNull { !it.processName.endsWith(":crash") }
            if (last != null && prefs.getLong("shown", 0) != last.timestamp) {
                val normal = setOf(ApplicationExitInfo.REASON_EXIT_SELF, ApplicationExitInfo.REASON_USER_REQUESTED, ApplicationExitInfo.REASON_USER_STOPPED, ApplicationExitInfo.REASON_PACKAGE_UPDATED, ApplicationExitInfo.REASON_PERMISSION_CHANGE)
                if (last.reason !in normal || crashFile(this).exists()) {
                    abnormal = true
                    prefs.edit().putLong("shown", last.timestamp).apply()
                    val trace = runCatching { last.traceInputStream?.bufferedReader()?.use { it.readText().take(40_000) } }.getOrNull()
                    exitText = "Exit reason: ${reasonName(last.reason)} (status ${last.status})\n" +
                        "Description: ${last.description ?: "-"}\n" +
                        "Memory at exit: pss ${last.pss / 1024} MB, rss ${last.rss / 1024} MB\n" +
                        "Process: ${last.processName}\n" +
                        (if (trace != null) "\n--- Android trace ---\n$trace\n" else "")
                }
            }
        }
        if (!abnormal) return
        val report = buildString {
            append(header(this@DiagApp))
            exitText?.let { append(it).append('\n') }
            crashFile(this@DiagApp).takeIf { it.exists() }?.let { append("--- Crash ---\n").append(it.readText().take(30_000)).append("\n\n") }
            append("--- Last run: steps and game console ---\n")
            append(runCatching { lastStepsFile(this@DiagApp).readText() }.getOrDefault("(none)"))
        }
        reportFile(this).writeText(report)
        crashFile(this).delete()
        startActivity(Intent(this, CrashReportActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    private fun isCrashProcess(): Boolean = Build.VERSION.SDK_INT >= 28 && getProcessName().endsWith(":crash")

    /** Appends steps and console lines with a time offset; keeps the file small. */
    private class Recorder(private val c: Context) : BootHooks.Listener {
        private val t0 = System.currentTimeMillis()
        private var consoleLines = 0

        @Synchronized private fun write(line: String) {
            runCatching {
                val f = stepsFile(c)
                if (f.length() < 200_000) f.appendText("+${System.currentTimeMillis() - t0} ms  $line\n")
            }
        }

        override fun stage(what: String) = write(what)

        override fun console(line: String) {
            if (consoleLines++ < 300) write("console $line".take(600))
        }
    }

    companion object {
        /** The report for a crash that just happened (this run's steps). */
        fun composeNow(c: Context): String = header(c) +
            "--- Crash ---\n" + runCatching { crashFile(c).readText() }.getOrDefault("(not saved)") +
            "\n\n--- This run: steps and game console ---\n" + runCatching { stepsFile(c).readText() }.getOrDefault("(none)")

        fun reportFile(c: Context): File = File(c.filesDir, "last-crash.txt")
        private fun crashFile(c: Context): File = File(c.filesDir, "java-crash.txt")
        private fun stepsFile(c: Context): File = File(c.filesDir, "steps.txt")
        private fun lastStepsFile(c: Context): File = File(c.filesDir, "steps-last.txt")

        private fun reasonName(r: Int): String = when (r) {
            ApplicationExitInfo.REASON_CRASH -> "crash (Java)"
            ApplicationExitInfo.REASON_CRASH_NATIVE -> "native crash"
            ApplicationExitInfo.REASON_ANR -> "app not responding"
            ApplicationExitInfo.REASON_LOW_MEMORY -> "low memory"
            ApplicationExitInfo.REASON_SIGNALED -> "killed by a signal"
            ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "start-up failure"
            ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "too much resource use"
            ApplicationExitInfo.REASON_DEPENDENCY_DIED -> "a dependency died"
            ApplicationExitInfo.REASON_OTHER -> "other"
            else -> "code $r"
        }

        fun header(c: Context): String {
            val pi = runCatching { c.packageManager.getPackageInfo(c.packageName, 0) }.getOrNull()
            val wv = runCatching { WebView.getCurrentWebViewPackage() }.getOrNull()
            val am = c.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val mi = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
            return "Chronicle of CHAGY test build ${pi?.versionName ?: "?"} (${c.packageName})\n" +
                "Device: ${Build.MANUFACTURER} ${Build.MODEL} (${Build.DEVICE})\n" +
                "Android: ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT}), security patch ${Build.VERSION.SECURITY_PATCH}\n" +
                "WebView: ${wv?.packageName ?: "?"} ${wv?.versionName ?: "?"}\n" +
                "RAM: ${mi.totalMem / 1_048_576} MB total, app limit ${am.memoryClass} MB (large ${am.largeMemoryClass} MB)\n" +
                "ABI: ${Build.SUPPORTED_ABIS.joinToString()}\n" +
                "Time: ${java.util.Date()}\n\n"
        }
    }
}
