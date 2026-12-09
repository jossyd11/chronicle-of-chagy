package app.chronicleofchagy.diag

import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import android.os.Process
import android.webkit.WebView
import app.chronicleofchagy.BootHooks
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import kotlin.system.exitProcess

/**
 * Test builds only (debug and staging; never release). Installed before any library starts:
 * - records start-up steps and the game's console (BootHooks) to a file, written as they happen,
 *   so even a native crash leaves a trail;
 * - catches Java/Kotlin crashes into a file;
 * - DiagLauncherActivity (the test builds' launcher) shows all of it, plus Android's own exit
 *   reason, the next time the app is opened.
 */
class DiagApp : Application() {
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(base)
        // each new process: the previous run's steps become "last run"
        runCatching {
            val log = stepsFile(this)
            if (log.exists() && log.length() > 0) log.copyTo(lastStepsFile(this), overwrite = true)
            log.writeText("")
        }
        BootHooks.listener = Recorder(this)
        BootHooks.stage("app: attach")
        // the previous run ended badly: send its report now, before anything else can fail
        runCatching { uploadLastExit() }
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching {
                val sw = StringWriter()
                error.printStackTrace(PrintWriter(sw))
                crashFile(this).writeText("Thread: ${thread.name}\n\n$sw")
                BootHooks.stage("CRASH: ${error.javaClass.name}: ${error.message}")
            }
            runCatching { DiagUpload.send(this, "JAVA CRASH (sent at once)\n" + report(this) + "\n=== This run so far ===\n" + stepsFile(this).readText()) }
            Process.killProcess(Process.myPid())
            exitProcess(10)
        }
    }

    override fun onCreate() {
        super.onCreate()
        BootHooks.stage("app: created")
    }

    /** Sends one report per abnormal exit Android recorded (Android 11+), plus a first-run ping. */
    private fun uploadLastExit() {
        val prefs = getSharedPreferences("diag", MODE_PRIVATE)
        if (!prefs.getBoolean("pinged", false)) {
            prefs.edit().putBoolean("pinged", true).commit()
            DiagUpload.send(this, "FIRST START (install check)\n" + header(this), 2500)
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        val am = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val last = am.getHistoricalProcessExitReasons(packageName, 0, 1).firstOrNull() ?: return
        val normal = setOf(ApplicationExitInfo.REASON_EXIT_SELF, ApplicationExitInfo.REASON_USER_REQUESTED, ApplicationExitInfo.REASON_USER_STOPPED, ApplicationExitInfo.REASON_PACKAGE_UPDATED)
        if (last.reason in normal || prefs.getLong("uploaded", 0) == last.timestamp) return
        prefs.edit().putLong("uploaded", last.timestamp).commit()
        DiagUpload.send(this, "ABNORMAL EXIT (sent on the next start)\n" + report(this))
    }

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
        fun stepsFile(c: Context): File = File(c.filesDir, "steps.txt")
        fun lastStepsFile(c: Context): File = File(c.filesDir, "steps-last.txt")
        fun crashFile(c: Context): File = File(c.filesDir, "java-crash.txt")
        fun webTestFile(c: Context): File = File(c.filesDir, "webview-test.txt")

        private fun reasonName(r: Int): String = when (r) {
            ApplicationExitInfo.REASON_CRASH -> "CRASH (Java)"
            ApplicationExitInfo.REASON_CRASH_NATIVE -> "NATIVE CRASH"
            ApplicationExitInfo.REASON_ANR -> "NOT RESPONDING"
            ApplicationExitInfo.REASON_LOW_MEMORY -> "LOW MEMORY"
            ApplicationExitInfo.REASON_SIGNALED -> "KILLED BY SIGNAL"
            ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "START-UP FAILURE"
            ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "TOO MUCH RESOURCE USE"
            ApplicationExitInfo.REASON_DEPENDENCY_DIED -> "DEPENDENCY DIED"
            ApplicationExitInfo.REASON_EXIT_SELF -> "exited normally"
            ApplicationExitInfo.REASON_USER_REQUESTED -> "closed by the user"
            ApplicationExitInfo.REASON_USER_STOPPED -> "force-stopped"
            ApplicationExitInfo.REASON_PACKAGE_UPDATED -> "app updated"
            ApplicationExitInfo.REASON_OTHER -> "other"
            else -> "code $r"
        }

        /** Android's last exits for this app (Android 11+), newest first, with traces when kept. */
        fun exits(c: Context): String {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return "Exit reasons need Android 11 or newer.\n"
            return runCatching {
                val am = c.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                val list = am.getHistoricalProcessExitReasons(c.packageName, 0, 4)
                if (list.isEmpty()) return "No earlier exits recorded.\n"
                buildString {
                    list.forEachIndexed { i, e ->
                        append("#${i + 1} ${java.util.Date(e.timestamp)}  ${reasonName(e.reason)}  status=${e.status}  importance=${e.importance}\n")
                        append("    ${e.description ?: "-"}  (pss ${e.pss / 1024} MB, rss ${e.rss / 1024} MB)\n")
                        if (i == 0) {
                            val trace = runCatching { e.traceInputStream?.bufferedReader()?.use { it.readText().take(30_000) } }.getOrNull()
                            if (trace != null) append("--- trace ---\n").append(trace).append("\n")
                        }
                    }
                }
            }.getOrElse { "Could not read exit reasons: ${it.message}\n" }
        }

        fun header(c: Context): String {
            val pi = runCatching { c.packageManager.getPackageInfo(c.packageName, 0) }.getOrNull()
            val wv = runCatching { WebView.getCurrentWebViewPackage() }.getOrNull()
            val am = c.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val mi = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
            return "Chronicle of CHAGY test build ${pi?.versionName ?: "?"} (${c.packageName})\n" +
                "Device: ${Build.MANUFACTURER} ${Build.MODEL} (${Build.DEVICE}, ${Build.HARDWARE})\n" +
                "Android: ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT}), patch ${Build.VERSION.SECURITY_PATCH}\n" +
                "WebView: ${wv?.packageName ?: "?"} ${wv?.versionName ?: "?"}\n" +
                "RAM: ${mi.totalMem / 1_048_576} MB, app limit ${am.memoryClass} MB (large ${am.largeMemoryClass} MB)\n" +
                "ABI: ${Build.SUPPORTED_ABIS.joinToString()}\n" +
                "Report time: ${java.util.Date()}\n"
        }

        fun report(c: Context): String = buildString {
            append(header(c)).append('\n')
            append("=== Android exit records ===\n").append(exits(c)).append('\n')
            crashFile(c).takeIf { it.exists() }?.let { append("=== Java crash ===\n").append(it.readText().take(30_000)).append("\n\n") }
            webTestFile(c).takeIf { it.exists() }?.let { append("=== Web view + 3D test ===\n").append(it.readText()).append("\n\n") }
            append("=== Last run: steps and game console ===\n")
            append(runCatching { lastStepsFile(c).readText() }.getOrDefault("").ifBlank { "(no earlier run recorded)" })
        }
    }
}
