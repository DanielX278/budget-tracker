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

/**
 * Compact bright-mode styling helpers aligned with Budget Tracker DESIGN.md.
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
    val SURPLUS_TEXT = Color.parseColor("#065F46")
    val TRIAGE_CONTAINER = Color.parseColor("#FEF5E4")
    val TRIAGE_TEXT = Color.parseColor("#92400E")
    val ALERT_CONTAINER = Color.parseColor("#FFEBEF")
    val ALERT_TEXT = Color.parseColor("#9F1239")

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
        typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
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
        typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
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
