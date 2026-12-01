package dev.dino.browser.ui.pixel

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import kotlin.math.PI
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/** Bright, main, and dark blood. */
val BloodColors = listOf(Color(0xFFE5202B), Color(0xFFB3101B), Color(0xFF7A0A12))

/** When every part of the screen is covered. */
const val BLOOD_COVERED_MS = 1_100

private const val SPLATS = 24

/** Repeatable pseudo-random value from 0 up to 1. */
fun pixelNoise(seed: Int): Float {
    val value = sin(seed * 127.1) * 43758.5453
    return (value - floor(value)).toFloat()
}

private fun progress(time: Float, start: Float, duration: Float): Float =
    ((time - start) / duration).coerceIn(0f, 1f)

/** Splashes pixel blood over the screen, then lets it run down until nothing else shows. */
fun DrawScope.drawPixelBlood(timeMs: Float) {
    val cell = ceil(size.width / 64f).coerceAtLeast(1f)
    val columns = ceil(size.width / cell).toInt()
    val rows = ceil(size.height / cell).toInt()
    fun block(color: Color, x: Int, y: Int, width: Int, height: Int) =
        drawRect(color, Offset(x * cell, y * cell), Size(width * cell, height * cell))

    if (timeMs < BLOOD_COVERED_MS) {
        repeat(SPLATS) { index ->
            val grown = progress(timeMs, index * 17f, 130f)
            if (grown == 0f) return@repeat
            // The first splat lands around the game, where the dino makes the catch.
            val x = ((if (index == 0) .4f else pixelNoise(index + 1)) * columns).roundToInt()
            val y = ((if (index == 0) .5f else pixelNoise(index + 50)) * rows).roundToInt()
            val scale = if (index == 0) .2f else .05f + .11f * pixelNoise(index + 90)
            val radius = max(1, (scale * columns * grown).roundToInt())
            val color = if (index % 3 == 2) BloodColors[2] else BloodColors[1]

            for (offset in -radius..radius) {
                val half = sqrt((radius * radius - offset * offset).toFloat())
                val left = (half * (.75f + .4f * pixelNoise(index * 31 + offset))).roundToInt()
                val right = (half * (.75f + .4f * pixelNoise(index * 57 + offset))).roundToInt()
                block(color, x - left, y + offset, left + right + 1, 1)
            }
            repeat(7) { drop ->
                val angle = pixelNoise(index * 13 + drop) * 2f * PI.toFloat()
                val distance = radius * (1.15f + pixelNoise(index * 17 + drop))
                val side = 1 + (pixelNoise(index * 19 + drop) * 2f).toInt()
                block(color, (x + cos(angle) * distance).roundToInt(), (y + sin(angle) * distance).roundToInt(), side, side)
            }
            val dripLength = radius * 2.2f * progress(timeMs, 160f + index * 17f, 700f)
            repeat(3) { drip ->
                val dripX = x + ((pixelNoise(index * 23 + drip) - .5f) * radius * 1.4f).roundToInt()
                block(color, dripX, y, 1, radius + (dripLength * pixelNoise(index * 29 + drip)).roundToInt())
            }
            block(BloodColors[0], x - radius / 2, y - radius / 2, max(1, radius / 2), max(1, radius / 4))
        }
    }

    for (column in 0 until columns) {
        // Neighbouring columns share a delay, which gives chunky drips.
        val delay = 480f + 280f * pixelNoise(column / 2 + 11)
        val bottom = ceil(progress(timeMs, delay, 320f) * rows).toInt()
        if (bottom == 0) continue
        block(if (pixelNoise(column / 3 + 70) > .72f) BloodColors[2] else BloodColors[1], column, 0, 1, bottom)
        if (bottom < rows) block(BloodColors[0], column, bottom - 1, 1, 1)
    }
}
