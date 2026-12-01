package dev.dino.browser.ui.pixel

import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

/** A rectangle with stair-stepped corners: the pixel-art version of a rounded rectangle. */
class PixelShape(private val insets: List<Int>, private val pixel: Dp = 2.dp) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val wanted = with(density) { pixel.toPx() }
        val largest = (insets.maxOrNull() ?: 0).coerceAtLeast(insets.size).coerceAtLeast(1)
        val unit = minOf(wanted, size.minDimension / (2f * largest))
        val path = Path().apply {
            moveTo(insets.first() * unit, 0f)
            lineTo(size.width - insets.first() * unit, 0f)
            insets.indices.forEach { row ->
                lineTo(size.width - insets[row] * unit, (row + 1) * unit)
                lineTo(size.width - (insets.getOrNull(row + 1) ?: 0) * unit, (row + 1) * unit)
            }
            insets.indices.reversed().forEach { row ->
                lineTo(size.width - (insets.getOrNull(row + 1) ?: 0) * unit, size.height - (row + 1) * unit)
                lineTo(size.width - insets[row] * unit, size.height - (row + 1) * unit)
            }
            lineTo(size.width - insets.first() * unit, size.height)
            lineTo(insets.first() * unit, size.height)
            insets.indices.forEach { row ->
                lineTo(insets[row] * unit, size.height - (row + 1) * unit)
                lineTo((insets.getOrNull(row + 1) ?: 0) * unit, size.height - (row + 1) * unit)
            }
            insets.indices.reversed().forEach { row ->
                lineTo((insets.getOrNull(row + 1) ?: 0) * unit, (row + 1) * unit)
                lineTo(insets[row] * unit, (row + 1) * unit)
            }
            close()
        }
        return Outline.Generic(path)
    }

    companion object {
        val Small = PixelShape(listOf(2, 1))
        val Large = PixelShape(listOf(5, 3, 2, 1, 1))
    }
}
