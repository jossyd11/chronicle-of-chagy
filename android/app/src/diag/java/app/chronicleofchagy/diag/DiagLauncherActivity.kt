package app.chronicleofchagy.diag

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import app.chronicleofchagy.BootHooks
import app.chronicleofchagy.MainActivity

/**
 * The test builds' start screen (plain Android views: no web view, no plugins). Shows why the
 * last run ended and starts the game normally or with parts switched off, so a single install
 * tells which part fails on a device.
 */
class DiagLauncherActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val report = DiagApp.report(this)
        val d = resources.displayMetrics.density
        val pad = (14 * d).toInt()
        val scroll = ScrollView(this).apply { setBackgroundColor(Color.rgb(5, 7, 13)) }
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(pad, pad, pad, pad) }
        scroll.addView(root)
        fun text(s: String, size: Float, color: Int, bold: Boolean = false, mono: Boolean = false) = TextView(this).apply {
            text = s
            textSize = size
            setTextColor(color)
            if (bold) setTypeface(typeface, Typeface.BOLD)
            if (mono) typeface = Typeface.MONOSPACE
            setTextIsSelectable(mono)
            setPadding(0, (4 * d).toInt(), 0, (4 * d).toInt())
        }
        fun button(label: String, onClick: () -> Unit) = Button(this).apply {
            text = label
            isAllCaps = true
            setOnClickListener { onClick() }
        }
        fun start(label: String, skip: ArrayList<String>) {
            BootHooks.stage("launcher: START $label (skip ${skip.joinToString().ifEmpty { "nothing" }})")
            startActivity(Intent(this, MainActivity::class.java).putStringArrayListExtra(MainActivity.EXTRA_SKIP_PLUGINS, skip))
            finish()
        }
        root.addView(text("CHRONICLE OF CHAGY · TEST BUILD", 20f, Color.rgb(25, 227, 201), bold = true))
        root.addView(text("Start the game below. If it closes, open the app again: this screen then shows why. Send the report with SHARE or COPY.", 14f, Color.rgb(216, 246, 242)))
        val row1 = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        row1.addView(button("1 · START GAME (normal)") { start("normal", arrayListOf()) })
        row1.addView(button("2 · START WITHOUT ADMOB") { start("no AdMob", arrayListOf("AdMob")) })
        row1.addView(button("3 · START WITHOUT KICK STREAMING") { start("no KickLive", arrayListOf("KickLivePlugin")) })
        row1.addView(button("4 · START WITHOUT BOTH") { start("no AdMob, no KickLive", arrayListOf("AdMob", "KickLivePlugin")) })
        row1.addView(button("5 · TEST WEB VIEW + 3D ONLY") {
            BootHooks.stage("launcher: web view test")
            startActivity(Intent(this, WebViewTestActivity::class.java))
        })
        root.addView(row1)
        val row2 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        row2.addView(button("COPY REPORT") {
            (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Crash report", DiagApp.report(this)))
            Toast.makeText(this, "Report copied", Toast.LENGTH_SHORT).show()
        })
        row2.addView(button("SHARE REPORT") {
            startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, "Chronicle of CHAGY test report").putExtra(Intent.EXTRA_TEXT, DiagApp.report(this)), "Send the report"))
        })
        root.addView(row2)
        root.addView(text("REPORT", 14f, Color.rgb(255, 179, 71), bold = true))
        root.addView(text(report, 11f, Color.rgb(200, 220, 222), mono = true))
        setContentView(scroll, android.view.ViewGroup.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
    }
}
