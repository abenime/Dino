package dev.dino.browser.ui.dino

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import dev.dino.browser.contracts.DinosaurDefinition
import kotlin.math.floor

/** Pixel sprite keyed by the canonical shared dinosaur identity. */
@Composable
fun DinoGlyph(dinosaur: DinosaurDefinition, modifier: Modifier = Modifier) {
    val sprite = DinoSprites.sprite(dinosaur.id.value)
    Canvas(modifier.semantics { contentDescription = "${dinosaur.displayName} dinosaur" }) {
        val pixel = floor(minOf(size.width / 32f, size.height / 20f)).coerceAtLeast(1f)
        drawSprite(sprite, Offset((size.width - 32f * pixel) / 2f, (size.height - 20f * pixel) / 2f), pixel)
    }
}

/** Snaps the origin to whole device pixels so no seams appear between sprite pixels. */
fun DrawScope.drawSprite(sprite: PixelSprite, topLeft: Offset, pixel: Float) {
    val left = floor(topLeft.x)
    val top = floor(topLeft.y)
    sprite.rows.forEachIndexed { y, row ->
        row.forEachIndexed { x, cell ->
            val color = sprite.colors.getOrNull(cell - '0') ?: return@forEachIndexed
            drawRect(color, Offset(left + x * pixel, top + y * pixel), Size(pixel, pixel))
        }
    }
}
