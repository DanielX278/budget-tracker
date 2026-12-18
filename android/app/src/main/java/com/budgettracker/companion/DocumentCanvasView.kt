package com.budgettracker.companion

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View

/**
 * Lightweight canvas view supporting pinch-zoom, double-tap zoom, and pan
 * for inspecting shared PDF pages and receipt photos while logging an expense.
 */
class DocumentCanvasView(context: Context) : View(context) {

    private var pageBitmap: Bitmap? = null
    private val drawMatrix = Matrix()
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)

    private var currentZoom = 1f
    private var baseZoom = 1f
    private var panX = 0f
    private var panY = 0f
    private var lastTouchX = 0f
    private var lastTouchY = 0f
    private var dragging = false

    private val pinchDetector = ScaleGestureDetector(
        context,
        object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: ScaleGestureDetector): Boolean {
                val factor = detector.scaleFactor
                val nextZoom = (currentZoom * factor).coerceIn(1f, 5f)
                val applied = nextZoom / currentZoom
                currentZoom = nextZoom
                panX = (panX - detector.focusX) * applied + detector.focusX
                panY = (panY - detector.focusY) * applied + detector.focusY
                clampPan()
                invalidate()
                return true
            }
        },
    )

    private val tapDetector = GestureDetector(
        context,
        object : GestureDetector.SimpleOnGestureListener() {
            override fun onDoubleTap(e: MotionEvent): Boolean {
                if (currentZoom > 1.2f) {
                    resetTransform()
                } else {
                    currentZoom = 2.4f
                    panX = width / 2f - (e.x - panX) * 2.4f
                    panY = height / 2f - (e.y - panY) * 2.4f
                    clampPan()
                    invalidate()
                }
                return true
            }
        },
    )

    fun displayBitmap(bitmap: Bitmap?) {
        val old = pageBitmap
        pageBitmap = bitmap
        if (old != null && old != bitmap && !old.isRecycled) {
            old.recycle()
        }
        resetTransform()
    }

    private fun resetTransform() {
        currentZoom = 1f
        val bmp = pageBitmap
        if (bmp != null && width > 0 && height > 0) {
            baseZoom = minOf(width.toFloat() / bmp.width, height.toFloat() / bmp.height)
            val drawnW = bmp.width * baseZoom
            val drawnH = bmp.height * baseZoom
            panX = (width - drawnW) / 2f
            panY = (height - drawnH) / 2f
        } else {
            baseZoom = 1f
            panX = 0f
            panY = 0f
        }
        invalidate()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        resetTransform()
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        parent?.requestDisallowInterceptTouchEvent(currentZoom > 1.05f)
        pinchDetector.onTouchEvent(event)
        tapDetector.onTouchEvent(event)

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                lastTouchX = event.x
                lastTouchY = event.y
                dragging = true
            }
            MotionEvent.ACTION_MOVE -> {
                if (dragging && !pinchDetector.isInProgress && currentZoom > 1.01f) {
                    panX += event.x - lastTouchX
                    panY += event.y - lastTouchY
                    lastTouchX = event.x
                    lastTouchY = event.y
                    clampPan()
                    invalidate()
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> dragging = false
        }
        return true
    }

    private fun clampPan() {
        val bmp = pageBitmap ?: return
        val totalScale = baseZoom * currentZoom
        val contentW = bmp.width * totalScale
        val contentH = bmp.height * totalScale

        panX = if (contentW <= width) {
            (width - contentW) / 2f
        } else {
            panX.coerceIn(width - contentW, 0f)
        }

        panY = if (contentH <= height) {
            (height - contentH) / 2f
        } else {
            panY.coerceIn(height - contentH, 0f)
        }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val bmp = pageBitmap ?: return
        if (bmp.isRecycled) return
        val scale = baseZoom * currentZoom
        drawMatrix.reset()
        drawMatrix.postScale(scale, scale)
        drawMatrix.postTranslate(panX, panY)
        val bounds = RectF(0f, 0f, bmp.width.toFloat(), bmp.height.toFloat())
        drawMatrix.mapRect(bounds)
        canvas.drawBitmap(bmp, drawMatrix, paint)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        val old = pageBitmap
        pageBitmap = null
        if (old != null && !old.isRecycled) old.recycle()
    }
}
