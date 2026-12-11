package app.chronicleofchagy.live

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.Typeface
import androidx.core.content.ContextCompat
import app.chronicleofchagy.R

/**
 * The "be right back" card the stream shows while the streamer is outside the game: YAWA ZONE
 * branding on the game's dark teal, drawn once at the stream's size. It holds no player data.
 */
object PrivacyCard {
    private const val BG_TOP = 0xFF03060A.toInt()
    private const val BG_BOTTOM = 0xFF06222A.toInt()
    private const val CYAN = 0xFF6FF7FF.toInt()
    private const val TEAL = 0xFF19E3C9.toInt()
    private const val AMBER = 0xFFFFB347.toInt()
    private const val MUTED = 0xFF9FB6C4.toInt()

    fun draw(context: Context, w: Int, h: Int): Bitmap {
        val bmp = Bitmap.createBitmap(w.coerceAtLeast(2), h.coerceAtLeast(2), Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        p.shader = LinearGradient(0f, 0f, 0f, h.toFloat(), BG_TOP, BG_BOTTOM, Shader.TileMode.CLAMP)
        c.drawRect(0f, 0f, w.toFloat(), h.toFloat(), p)
        p.shader = null

        // a faint grid, like the game's menus
        p.color = Color.argb(22, 25, 227, 201)
        p.strokeWidth = (h / 540f).coerceAtLeast(1f)
        val step = h / 9f
        var x = 0f
        while (x <= w) { c.drawLine(x, 0f, x, h.toFloat(), p); x += step }
        var y = 0f
        while (y <= h) { c.drawLine(0f, y, w.toFloat(), y, p); y += step }

        val cx = w / 2f
        val icon = h * 0.2f
        runCatching {
            ContextCompat.getDrawable(context, R.mipmap.ic_launcher)?.let { d ->
                d.setBounds((cx - icon / 2).toInt(), (h * 0.12f).toInt(), (cx + icon / 2).toInt(), (h * 0.12f + icon).toInt())
                d.draw(c)
            }
        }

        fun text(s: String, size: Float, color: Int, top: Float, bold: Boolean, spacing: Float) {
            p.textAlign = Paint.Align.CENTER
            p.typeface = if (bold) Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD) else Typeface.SANS_SERIF
            p.textSize = size
            p.letterSpacing = spacing
            p.color = color
            p.setShadowLayer(if (bold) size * 0.25f else 0f, 0f, 0f, color)
            c.drawText(s, cx, top, p)
            p.clearShadowLayer()
        }
        text("YAWA ZONE", h * 0.11f, CYAN, h * 0.47f, true, 0.12f)
        text("GENESIS", h * 0.055f, TEAL, h * 0.555f, true, 0.4f)
        text("BE RIGHT BACK", h * 0.06f, AMBER, h * 0.69f, true, 0.25f)
        text("The streamer stepped out of the game. The stream stays private until they return.", h * 0.03f, MUTED, h * 0.77f, false, 0.02f)
        return bmp
    }
}
