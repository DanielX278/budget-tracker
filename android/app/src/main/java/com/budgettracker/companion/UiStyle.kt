package com.budgettracker.companion

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat

/**
 * Adaptive Material-You atmosphere palette aligned with Budget Tracker DESIGN.md
 * ("The Kinetic Porcelain Atelier").
 */
enum class AtmosphereTheme(
    val containerColor: Int,
    val labelInk: Int,
    val accentColor: Int,
    val fluxStrands: IntArray,
) {
    OCEAN(
        containerColor = Color.parseColor("#E8F4FD"),
        labelInk = Color.parseColor("#0C4A6E"),
        accentColor = Color.parseColor("#0369A1"),
        fluxStrands = intArrayOf(
            Color.parseColor("#006BA6"),
            Color.parseColor("#0096C7"),
            Color.parseColor("#2EC4B6"),
        ),
    ),
    SURPLUS(
        containerColor = Color.parseColor("#E7F8F0"),
        labelInk = Color.parseColor("#064E3B"),
        accentColor = Color.parseColor("#047857"),
        fluxStrands = intArrayOf(
            Color.parseColor("#1B6B4A"),
            Color.parseColor("#2D9B6E"),
            Color.parseColor("#52B788"),
        ),
    ),
    TRIAGE(
        containerColor = Color.parseColor("#FEF5E4"),
        labelInk = Color.parseColor("#78350F"),
        accentColor = Color.parseColor("#B45309"),
        fluxStrands = intArrayOf(
            Color.parseColor("#E03E41"),
            Color.parseColor("#E87A1E"),
            Color.parseColor("#D4A00F"),
        ),
    ),
    ALERT(
        containerColor = Color.parseColor("#FFEBEF"),
        labelInk = Color.parseColor("#881337"),
        accentColor = Color.parseColor("#BE123C"),
        fluxStrands = intArrayOf(
            Color.parseColor("#B81424"),
            Color.parseColor("#E55322"),
            Color.parseColor("#D98A16"),
        ),
    ),
}

/**
 * Bright-mode styling helpers aligned with Budget Tracker DESIGN.md.
 * Uses bundled Manrope & JetBrains Mono fonts with tabular numerals.
 */
object UiStyle {
    val CANVAS_PORCELAIN = Color.parseColor("#FCFCFA")
    val SURFACE_STONE = Color.parseColor("#F4F3EF")
    val SURFACE_STONE_HOVER = Color.parseColor("#ECEAE4")
    val SURFACE_WHITE = Color.parseColor("#FFFFFF")
    val BORDER_HAIRLINE = Color.parseColor("#E4E2DC")

    val INK_PRIMARY = Color.parseColor("#16181D")
    val INK_SECONDARY = Color.parseColor("#474C57")
    val INK_MUTED = Color.parseColor("#656B78")

    val SKY_CONTAINER = Color.parseColor("#E8F4FD")
    val SKY_TEXT = Color.parseColor("#0C4A6E")
    val SURPLUS_CONTAINER = Color.parseColor("#E7F8F0")
    val SURPLUS_TEXT = Color.parseColor("#064E3B")
    val TRIAGE_CONTAINER = Color.parseColor("#FEF5E4")
    val TRIAGE_TEXT = Color.parseColor("#78350F")
    val ALERT_CONTAINER = Color.parseColor("#FFEBEF")
    val ALERT_TEXT = Color.parseColor("#881337")

    @Volatile private var cachedRegular: Typeface? = null
    @Volatile private var cachedSemiBold: Typeface? = null
    @Volatile private var cachedBold: Typeface? = null
    @Volatile private var cachedMono: Typeface? = null

    fun manropeRegular(context: Context): Typeface {
        return cachedRegular ?: (ResourcesCompat.getFont(context, R.font.manrope_regular)
            ?: Typeface.SANS_SERIF).also { cachedRegular = it }
    }

    fun manropeSemiBold(context: Context): Typeface {
        return cachedSemiBold ?: (ResourcesCompat.getFont(context, R.font.manrope_semibold)
            ?: Typeface.create("sans-serif-medium", Typeface.NORMAL)).also { cachedSemiBold = it }
    }

    fun manropeBold(context: Context): Typeface {
        return cachedBold ?: (ResourcesCompat.getFont(context, R.font.manrope_bold)
            ?: Typeface.create("sans-serif-medium", Typeface.BOLD)).also { cachedBold = it }
    }

    fun jetBrainsMono(context: Context): Typeface {
        return cachedMono ?: (ResourcesCompat.getFont(context, R.font.jetbrains_mono_medium)
            ?: Typeface.MONOSPACE).also { cachedMono = it }
    }

    fun applyTabularNums(tv: TextView) {
        tv.fontFeatureSettings = "tnum"
    }

    fun dp(context: Context, value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            context.resources.displayMetrics,
        ).toInt()

    fun roundedBg(
        context: Context,
        fillColor: Int,
        radiusDp: Int,
        strokeColor: Int? = null,
        strokeDp: Int = 1,
    ): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        setColor(fillColor)
        cornerRadius = dp(context, radiusDp).toFloat()
        if (strokeColor != null) {
            setStroke(dp(context, strokeDp), strokeColor)
        }
    }

    fun pillBg(context: Context, fillColor: Int, strokeColor: Int? = null): GradientDrawable =
        roundedBg(context, fillColor, 999, strokeColor)

    fun pillButton(
        context: Context,
        label: String,
        fillColor: Int = INK_PRIMARY,
        textColor: Int = SURFACE_WHITE,
        horizontalDp: Int = 16,
        verticalDp: Int = 10,
        onClick: () -> Unit,
    ): TextView = TextView(context).apply {
        text = label
        setTextColor(textColor)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
        typeface = manropeSemiBold(context)
        gravity = Gravity.CENTER
        background = pillBg(context, fillColor)
        setPadding(dp(context, horizontalDp), dp(context, verticalDp), dp(context, horizontalDp), dp(context, verticalDp))
        minHeight = dp(context, 42)
        setOnClickListener { onClick() }
    }

    fun statusBadge(
        context: Context,
        label: String,
        fillColor: Int,
        textColor: Int,
    ): TextView = TextView(context).apply {
        text = label
        setTextColor(textColor)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        typeface = manropeSemiBold(context)
        applyTabularNums(this)
        background = pillBg(context, fillColor)
        setPadding(dp(context, 10), dp(context, 4), dp(context, 10), dp(context, 4))
    }

    fun spacer(context: Context, heightDp: Int): View = View(context).apply {
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(context, heightDp),
        )
    }
}
