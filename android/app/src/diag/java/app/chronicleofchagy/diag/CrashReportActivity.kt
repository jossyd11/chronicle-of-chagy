package app.chronicleofchagy.diag

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import app.chronicleofchagy.MainActivity

/** Test builds only: shows why the app stopped, with COPY, SHARE and TRY AGAIN. Plain views, no web code. */
class CrashReportActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val report = if (intent.getBooleanExtra(EXTRA_NOW, false)) {
            DiagApp.composeNow(this)
        } else {
            runCatching { DiagApp.reportFile(this).readText() }.getOrDefault("No report was saved.")
        }
        val pad = (16 * resources.displayMetrics.density).toInt()
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(5, 7, 13))
            setPadding(pad, pad, pad, pad)
        }
        root.addView(TextView(this).apply {
            text = "The game stopped. Please send this report."
            setTextColor(Color.rgb(255, 179, 71))
            textSize = 18f
            setTypeface(typeface, Typeface.BOLD)
        })
        val buttons = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.START }
        fun btn(label: String, onClick: () -> Unit) = Button(this).apply { text = label; setOnClickListener { onClick() } }
        buttons.addView(btn("COPY") {
            (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Crash report", report))
            Toast.makeText(this, "Report copied", Toast.LENGTH_SHORT).show()
        })
        buttons.addView(btn("SHARE") {
            startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, "Chronicle of CHAGY crash report").putExtra(Intent.EXTRA_TEXT, report), "Send the report"))
        })
        buttons.addView(btn("TRY AGAIN") {
            startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
            finish()
        })
        root.addView(buttons)
        root.addView(ScrollView(this).apply {
            addView(TextView(this@CrashReportActivity).apply {
                text = report
                setTextColor(Color.rgb(216, 246, 242))
                textSize = 12f
                typeface = Typeface.MONOSPACE
                setTextIsSelectable(true)
            })
        }, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        setContentView(root, android.view.ViewGroup.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
    }

    companion object {
        const val EXTRA_NOW = "now"
    }
}
