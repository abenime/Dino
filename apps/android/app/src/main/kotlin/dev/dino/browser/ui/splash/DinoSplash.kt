package dev.dino.browser.ui.splash

import android.animation.ValueAnimator
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import dev.dino.browser.ui.dino.DinoSprites
import dev.dino.browser.ui.pixel.BloodColors
import dev.dino.browser.ui.pixel.pixelNoise
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.sin

/** "DINO" in Pixelify Sans Bold at 20 pixels, one character per pixel. */
private val Word = listOf(
    "######.....######...###....###....######..",
    "########...######...####...###..##########",
    "########...######...####...###..##########",
    "###...####...###....######.###..###....###",
    "###....###...###....######.###..###....###",
    "###....###...###....######.###..###....###",
    "###....###...###....######.###..###....###",
    "###....###...###....######.###..###....###",
    "###..#####...###....##########..###....###",
    "########...######...###..#####..##########",
    "########...######...###...####....######..",
    "######.....######...###....###....######..",
)

/** The game's scary dino. Its top [PEEK] rows, with the bleeding eye and jaws, show above the word. */
private val Rex = DinoSprites.dino("tyrannosaurus")
private const val PEEK = 13
private const val DINO_COLUMN = 12

private val Background = Color(0xFF202124)
private val Letter = Color(0xFFFFFFFF)
private val LetterShadow = Color(0xFF5F6368)
private const val BUILD_MS = 900f
private const val CELL_GROW_MS = 140f
private const val POP_AT_MS = 950f
private const val FADE_AT_MS = 2_000f
private const val FADE_MS = 260f

/**
 * The opening screen: "DINO" builds up pixel by pixel, then the scary dino rises behind it.
 * [onReveal] runs when the fade begins, so the app can appear underneath. [onFinished] runs at the end.
 */
@Composable
fun DinoSplash(onReveal: () -> Unit, onFinished: () -> Unit, modifier: Modifier = Modifier) {
    val reveal by rememberUpdatedState(onReveal)
    val finish by rememberUpdatedState(onFinished)
    // Without animations, show the finished picture briefly.
    val still = remember { !ValueAnimator.areAnimatorsEnabled() }
    var time by remember { mutableFloatStateOf(if (still) FADE_AT_MS - 400f else 0f) }

    LaunchedEffect(Unit) {
        val start = withFrameNanos { it }
        val offset = time
        var revealed = false
        val end = if (still) offset + 500f else FADE_AT_MS + FADE_MS
        val fadeAt = if (still) end - FADE_MS else FADE_AT_MS
        while (time < end) {
            time = offset + (withFrameNanos { it } - start) / 1_000_000f
            if (!revealed && time >= fadeAt) {
                revealed = true
                reveal()
            }
        }
        finish()
    }

    Canvas(modifier.fillMaxSize().semantics { contentDescription = "Dino" }) {
        val fadeAt = if (still) time.coerceAtLeast(0f) + 1f else FADE_AT_MS
        val alpha = (1f - (time - fadeAt) / FADE_MS).coerceIn(0f, 1f)
        drawRect(Background.copy(alpha = alpha))
        if (alpha <= 0f) return@Canvas

        val columns = Word.first().length
        val cell = floor(min(size.width * .64f / (columns + 1), size.height * .5f / (Word.size + PEEK))).coerceAtLeast(2f)
        val left = floor((size.width - columns * cell) / 2f)
        val wordTop = floor((size.height - Word.size * cell) / 2f + PEEK * cell / 2f)

        // The dino rises from behind the word with a springy bounce, and is hidden below the word's top edge.
        val popSeconds = ((time - POP_AT_MS) / 1_000f).coerceAtLeast(0f)
        if (time >= POP_AT_MS) {
            val rise = 1f - exp(-6f * popSeconds) * cos(11f * popSeconds)
            val top = floor(wordTop - PEEK * cell * rise)
            val sprite = Rex.frames.first()
            val dinoLeft = left + DINO_COLUMN * cell
            // Clipped at the word's top, so it never shows through the gaps between letters.
            clipRect(top = 0f, bottom = wordTop) {
                sprite.rows.forEachIndexed { row, cells ->
                    cells.forEachIndexed { column, char ->
                        val color = sprite.colors.getOrNull(char - '0') ?: return@forEachIndexed
                        drawRect(color.copy(alpha = alpha), Offset(dinoLeft + column * cell, top + row * cell), Size(cell, cell))
                    }
                }
                // Blood keeps dripping from its eye, like in the game.
                Rex.drip?.let { (dripX, dripY) ->
                    listOf(0f, 4f).forEach { offset ->
                        val fall = (popSeconds * 9f + offset) % 8f
                        drawRect(
                            BloodColors[0].copy(alpha = alpha),
                            Offset(dinoLeft + (dripX - floor(fall / 3f)) * cell, top + floor(dripY + fall) * cell),
                            Size(cell, cell),
                        )
                    }
                }
            }
        }

        // Each letter pixel grows in at its own moment, sweeping roughly left to right.
        var index = 0
        val shadow = floor(cell * .5f).coerceAtLeast(1f)
        listOf(LetterShadow to shadow, Letter to 0f).forEach { (color, shift) ->
            index = 0
            Word.forEachIndexed { row, cells ->
                cells.forEachIndexed { column, char ->
                    if (char != '#') return@forEachIndexed
                    index++
                    val appearAt = (BUILD_MS - CELL_GROW_MS) * (.6f * column / columns + .4f * pixelNoise(index * 7 + row))
                    val grow = ((time - appearAt) / CELL_GROW_MS).coerceIn(0f, 1f)
                    if (grow <= 0f) return@forEachIndexed
                    // A little overshoot makes each pixel pop into place.
                    val scale = grow + .25f * sin(grow * PI.toFloat())
                    val side = cell * scale
                    val x = left + column * cell + shift + (cell - side) / 2f
                    val y = wordTop + row * cell + shift + (cell - side) / 2f
                    drawRect(color.copy(alpha = alpha), Offset(x, y), Size(side, side))
                }
            }
        }
    }
}
