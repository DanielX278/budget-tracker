package com.budgettracker.companion

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.PI
import kotlin.math.sin

/**
 * Lightweight native Flux Knot ribbon accent echoing Budget Tracker DESIGN.md.
 * Renders 9 harmonic sinusoidal strands in the active AtmosphereTheme palette
 * with gentle continuous breathing (automatically paused when detached).
 */
class FluxKnotRibbonView(context: Context) : View(context) {

    private var theme: AtmosphereTheme = AtmosphereTheme.OCEAN
    private var phase: Float = 0f
    private var animator: ValueAnimator? = null

    private val path = Path()
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }

    fun setAtmosphere(atmosphere: AtmosphereTheme) {
        if (theme != atmosphere) {
            theme = atmosphere
            invalidate()
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        startBreathing()
    }

    override fun onDetachedFromWindow() {
        stopBreathing()
        super.onDetachedFromWindow()
    }

    private fun startBreathing() {
        stopBreathing()
        animator = ValueAnimator.ofFloat(0f, (2.0 * PI).toFloat()).apply {
            duration = 11_000L
            repeatCount = ValueAnimator.INFINITE
            interpolator = LinearInterpolator()
            addUpdateListener {
                phase = it.animatedValue as Float
                invalidate()
            }
            start()
        }
    }

    private fun stopBreathing() {
        animator?.cancel()
        animator = null
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return

        val strands = 9
        val steps = 28
        val palette = theme.fluxStrands
        val strokeBase = UiStyle.dp(context, 1).toFloat().coerceAtLeast(1.4f)

        for (i in 0 until strands) {
            val tStrand = i.toFloat() / (strands - 1).coerceAtLeast(1)
            val baseColor = palette[i % palette.size]
            val alpha = (42 + (sin(tStrand * PI) * 58).toInt()).coerceIn(28, 108)
            paint.color = Color.argb(alpha, Color.red(baseColor), Color.green(baseColor), Color.blue(baseColor))
            paint.strokeWidth = strokeBase * (0.85f + 0.5f * sin(tStrand * PI).toFloat())

            path.reset()
            val yOffset = h * (0.24f + tStrand * 0.52f)
            val amp = h * (0.14f + 0.08f * sin(tStrand * PI).toFloat())
            val freq = 1.65f + tStrand * 0.45f
            val strandPhase = phase + tStrand * 1.4f

            for (s in 0..steps) {
                val u = s.toFloat() / steps
                val x = u * w
                val envelope = sin(u * PI).toFloat()
                val wave = sin((u * freq * 2.0 * PI + strandPhase).toDouble()).toFloat()
                val harmonic = 0.35f * sin((u * 3.1 * PI - strandPhase * 0.7).toDouble()).toFloat()
                val y = yOffset + (wave + harmonic) * amp * (0.35f + 0.65f * envelope)
                if (s == 0) path.moveTo(x, y) else path.lineTo(x, y)
            }
            canvas.drawPath(path, paint)
        }
    }
}
