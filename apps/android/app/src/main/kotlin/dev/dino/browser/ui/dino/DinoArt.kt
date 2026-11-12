package dev.dino.browser.ui.dino

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import dev.dino.browser.contracts.DinosaurDefinition

/** Compact native preview keyed by the canonical shared dinosaur identity. */
@Composable
fun DinoGlyph(
    dinosaur: DinosaurDefinition,
    modifier: Modifier = Modifier,
    color: Color = Color(0xFF78D17A),
) {
    Canvas(modifier.semantics { contentDescription = "${dinosaur.displayName} dinosaur" }) {
        drawDino(dinosaur.id.value, color)
    }
}

private fun DrawScope.drawDino(id: String, color: Color) {
    val u = size.minDimension / 16f
    val ox = (size.width - 16f * u) / 2f
    val oy = (size.height - 14f * u) / 2f
    fun block(x: Float, y: Float, w: Float, h: Float, c: Color = color) =
        drawRect(c, Offset(ox + x * u, oy + y * u), Size(w * u, h * u))

    if (id == "brachiosaurus") {
        block(3f, 7f, 8f, 4f); block(9f, 3f, 2f, 6f); block(10f, 2f, 4f, 2f)
    } else {
        block(3f, 6f, 9f, 5f); block(8f, 3f, 6f, 5f); block(1f, 8f, 4f, 2f)
    }
    block(5f, 10f, 2f, 3f)
    block(9f, 10f, 2f, 3f)
    block(12f, 4f, 1f, 1f, Color(0xFF101510))

    when (id) {
        "triceratops" -> { block(13f, 5f, 2f, 1f); block(14f, 4f, 1f, 1f); block(9f, 2f, 2f, 2f) }
        "spinosaurus" -> { block(4f, 4f, 1f, 2f); block(6f, 3f, 1f, 3f); block(8f, 4f, 1f, 2f) }
        "ankylosaurus" -> { block(0f, 8f, 2f, 2f); block(0f, 7f, 1f, 1f) }
        "velociraptor" -> { block(11f, 9f, 3f, 1f); block(13f, 10f, 1f, 1f) }
        "stegosaurus" -> { block(4f, 4f, 1f, 2f); block(6f, 3f, 1f, 3f); block(8f, 4f, 1f, 2f); block(1f, 7f, 1f, 1f) }
        "parasaurolophus" -> block(8f, 2f, 6f, 1f, color.copy(alpha = .75f))
        "tyrannosaurus", "brachiosaurus" -> Unit
    }
}
