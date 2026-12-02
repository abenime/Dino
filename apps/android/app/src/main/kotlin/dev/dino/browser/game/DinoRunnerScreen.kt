package dev.dino.browser.game

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.runtime.derivedStateOf
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.animation.fadeOut
import androidx.compose.animation.fadeIn
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import dev.dino.browser.ui.dino.DinoSprites
import dev.dino.browser.ui.dino.PixelSprite
import dev.dino.browser.ui.pixel.PixelShape
import dev.dino.browser.ui.pixel.BloodColors
import dev.dino.browser.ui.pixel.pixelNoise
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.sin
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive

class RunnerViewModel(initial: RunnerState = RunnerState()) : ViewModel() {
    private val _state = MutableStateFlow(initial)
    val state: StateFlow<RunnerState> = _state.asStateFlow()

    fun tick(seconds: Float) { _state.value = RunnerGame.tick(_state.value, seconds) }
    fun jump() { _state.value = RunnerGame.jump(_state.value) }
    fun skip() { _state.value = RunnerGame.skip(_state.value) }

    /** Lets the first game be played again after it has been won. */
    fun resetIfUnlocked() {
        if (_state.value.phase == RunnerPhase.UNLOCKED) _state.value = RunnerState()
    }
}

@Composable
fun DinoRunnerScreen(
    onFirstFrame: () -> Unit,
    onUnlocked: () -> Unit,
    modifier: Modifier = Modifier,
    runnerViewModel: RunnerViewModel = viewModel { RunnerViewModel() },
    paused: Boolean = false,
    reducedMotion: Boolean = false,
    onClose: (() -> Unit)? = null,
) {
    val catchSeconds = remember { Animatable(0f) }
    // The game changes every frame. Only the canvas reads it every frame, so the rest of the
    // screen is rebuilt only when something it shows actually changes.
    val game = runnerViewModel.state.collectAsStateWithLifecycle()
    val phase by remember { derivedStateOf { game.value.phase } }
    val endless by remember { derivedStateOf { game.value.endless } }
    val score by remember { derivedStateOf { game.value.displayedScore } }
    val best by remember { derivedStateOf { maxOf(game.value.best, game.value.displayedScore) } }
    val canSkip by remember { derivedStateOf { game.value.canSkip } }
    val showHint by remember { derivedStateOf { game.value.jumps == 0 && game.value.phase == RunnerPhase.RUNNING } }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var resumed by androidx.compose.runtime.remember { mutableStateOf(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }

    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, _ ->
            resumed = lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }

    DisposableEffect(runnerViewModel) {
        onDispose { runnerViewModel.resetIfUnlocked() }
    }

    LaunchedEffect(Unit) {
        androidx.compose.runtime.withFrameNanos { }
        onFirstFrame()
    }

    LaunchedEffect(resumed, paused, phase) {
        if (!resumed || paused || phase == RunnerPhase.UNLOCKED) return@LaunchedEffect
        var previous = androidx.compose.runtime.withFrameNanos { it }
        while (currentCoroutineContext().isActive) {
            val now = androidx.compose.runtime.withFrameNanos { it }
            runnerViewModel.tick((now - previous) / 1_000_000_000f)
            previous = now
        }
    }

    LaunchedEffect(phase) {
        if (phase == RunnerPhase.UNLOCKED) {
            if (!reducedMotion) {
                catchSeconds.snapTo(0f)
                catchSeconds.animateTo(CATCH_SECONDS, tween((CATCH_SECONDS * 1_000).toInt(), easing = LinearEasing))
            }
            onUnlocked()
        }
    }

    // The whole screen is the jump button. Buttons on it still work, because they take their taps first.
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .pointerInput(runnerViewModel) {
                awaitEachGesture {
                    awaitFirstDown()
                    runnerViewModel.jump()
                }
            }
            .padding(20.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Column(Modifier.weight(1f).padding(end = 12.dp)) {
                Text(if (endless) "Dino run" else "Catch her to wake the browser", style = MaterialTheme.typography.headlineSmall)
                Text(if (endless) "Best $best" else "Score 100 to catch her and open Dino.", style = MaterialTheme.typography.bodySmall)
            }
            Text(score.toString().padStart(3, '0'), style = MaterialTheme.typography.headlineSmall)
        }

        // Shrinks on short screens, so the buttons below always fit.
        Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
            RunnerCanvas(
                state = { game.value },
                catchSeconds = { catchSeconds.value },
                modifier = Modifier.fillMaxWidth().aspectRatio(RunnerGame.WIDTH / RunnerGame.HEIGHT),
            )
            TapHint(visible = showHint, endless = endless)
        }

        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
            Text(
                when (phase) {
                    RunnerPhase.HIT -> "Ouch! Getting back up…"
                    RunnerPhase.UNLOCKED -> "Caught her!"
                    RunnerPhase.RUNNING -> ""
                },
                style = MaterialTheme.typography.labelLarge,
                color = if (phase == RunnerPhase.HIT) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onBackground,
            )
            onClose?.let { close ->
                FilledTonalButton(shape = PixelShape.Small, onClick = close, modifier = Modifier.padding(top = 8.dp)) { Text("Close") }
            }
            AnimatedVisibility(canSkip && phase != RunnerPhase.UNLOCKED) {
                FilledTonalButton(shape = PixelShape.Small, onClick = runnerViewModel::skip, modifier = Modifier.padding(top = 8.dp)) {
                    Text("Skip")
                }
            }
        }
    }
}

/** A faded, gently pulsing hint that goes away after the first jump. */
@Composable
private fun TapHint(visible: Boolean, endless: Boolean) {
    val pulse = rememberInfiniteTransition(label = "hint")
    val alpha by pulse.animateFloat(
        initialValue = .35f,
        targetValue = .7f,
        animationSpec = infiniteRepeatable(tween(900), RepeatMode.Reverse),
        label = "hint alpha",
    )
    AnimatedVisibility(visible, enter = fadeIn(), exit = fadeOut(tween(400))) {
        Text(
            if (endless) "Tap anywhere or press Space to jump" else "Tap anywhere to jump",
            style = MaterialTheme.typography.titleMedium,
            color = Color.White,
            modifier = Modifier.graphicsLayer { this.alpha = alpha },
        )
    }
}

/** Free play over the page area. The run is kept while the window is open, so it can be continued. */
@Composable
fun DinoFreePlay(paused: Boolean, onClose: () -> Unit, modifier: Modifier = Modifier) {
    val game: RunnerViewModel = viewModel(key = "free-play") { RunnerViewModel(RunnerState(endless = true)) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    DinoRunnerScreen(
        onFirstFrame = {},
        onUnlocked = {},
        runnerViewModel = game,
        paused = paused,
        onClose = onClose,
        modifier = modifier
            .focusRequester(focus)
            .onKeyEvent { event ->
                val jump = !paused && event.type == KeyEventType.KeyDown && event.key == Key.Spacebar
                if (jump) game.jump()
                jump
            }
            .focusable(),
    )
}

private val FarHills = listOf(5, 6, 7, 8, 9, 9, 8, 7, 6, 5, 5, 6, 7, 7, 6, 5, 4, 4, 4, 5)
private val NearHills = listOf(2, 2, 3, 4, 4, 3, 2, 1, 1, 2, 3, 3, 4, 5, 4, 3, 2, 1, 1, 1)
private val Moon = PixelSprite(
    rows = listOf("..0000", ".000000", "00110000", "00110000", "00000100", "00000000", ".001000", "..0000"),
    colors = listOf(Color(0xFFE8E8E8), Color(0xFFB0B0B0)),
)
private fun obstacleSprite(kind: ObstacleKind): PixelSprite = when (kind) {
    ObstacleKind.SKULLS -> DinoSprites.skulls
    ObstacleKind.HAND -> DinoSprites.hand
    ObstacleKind.GRAVE -> DinoSprites.grave
    ObstacleKind.TREE -> DinoSprites.tree
    ObstacleKind.TENTACLE -> DinoSprites.tentacle
    ObstacleKind.COFFIN -> DinoSprites.coffin
    ObstacleKind.REAPER -> DinoSprites.reaper
}.first()

private const val LUNGE_SECONDS = .38f
private const val CATCH_SECONDS = .85f
private const val HILL_BLOCK = 16f

/**
 * Draws in game units scaled to the screen. Every edge is rounded to a whole screen pixel,
 * so neighbouring art pixels always meet without gaps.
 */
private class GameDraw(private val scope: DrawScope) {
    val scale = scope.size.width / RunnerGame.WIDTH

    private fun snap(value: Float) = floor(value * scale)

    fun rect(color: Color, x: Float, y: Float, width: Float, height: Float) {
        val left = snap(x)
        val top = snap(y)
        val right = snap(x + width)
        val bottom = snap(y + height)
        if (right > left && bottom > top) scope.drawRect(color, Offset(left, top), Size(right - left, bottom - top))
    }

    /** Draws a sprite whose bottom-left corner is at [x], [bottom], as one picture scaled without blurring. */
    fun sprite(sprite: PixelSprite, x: Float, bottom: Float, pixel: Float) {
        val image = sprite.image()
        val left = snap(x)
        val top = snap(bottom - image.height * pixel)
        val right = snap(x + image.width * pixel)
        val base = snap(bottom)
        if (right <= left || base <= top) return
        scope.drawImage(
            image = image,
            dstOffset = IntOffset(left.toInt(), top.toInt()),
            dstSize = IntSize((right - left).toInt(), (base - top).toInt()),
            filterQuality = FilterQuality.None,
        )
    }
}

/** Each sprite is turned into a small picture once, then reused every frame. */
private val spriteImages = HashMap<PixelSprite, ImageBitmap>()

private fun PixelSprite.image(): ImageBitmap = spriteImages.getOrPut(this) {
    val width = rows.maxOf { it.length }
    val pixels = IntArray(width * rows.size)
    rows.forEachIndexed { y, row ->
        row.forEachIndexed { x, cell -> colors.getOrNull(cell - '0')?.let { pixels[y * width + x] = it.toArgb() } }
    }
    android.graphics.Bitmap.createBitmap(pixels, width, rows.size, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
}

@Composable
private fun RunnerCanvas(state: () -> RunnerState, catchSeconds: () -> Float, modifier: Modifier = Modifier) {
    val sky = Color(0xFF202020)
    val far = Color(0xFF2D2D2D)
    val near = Color(0xFF3E3E3E)
    val star = Color(0xFF9E9E9E)
    val dino = DinoSprites.dino("tyrannosaurus")
    Canvas(
        modifier = modifier
            .clip(PixelShape.Large)
            .semantics { contentDescription = "Runner game. Tap anywhere to jump." },
    ) {
        val state = state()
        val catchSeconds = catchSeconds()
        val draw = GameDraw(this)
        val ground = RunnerGame.GROUND
        draw.rect(sky, 0f, 0f, RunnerGame.WIDTH, RunnerGame.HEIGHT)
        listOf(.08f to .12f, .22f to .3f, .37f to .08f, .52f to .24f, .64f to .1f, .93f to .34f).forEach { (x, y) ->
            draw.rect(star, RunnerGame.WIDTH * x, RunnerGame.HEIGHT * y, 4f, 4f)
        }
        draw.sprite(Moon, 600f, 100f, 8f)

        fun hills(heights: List<Int>, speed: Float, color: Color) {
            val offset = state.distance * speed
            val first = (offset / HILL_BLOCK).toInt()
            val shift = offset % HILL_BLOCK
            for (column in 0..(RunnerGame.WIDTH / HILL_BLOCK).toInt() + 1) {
                val height = heights[(first + column) % heights.size] * HILL_BLOCK
                draw.rect(color, column * HILL_BLOCK - shift, ground - height, HILL_BLOCK, height)
            }
        }
        hills(FarHills, .05f, far)
        hills(NearHills, .14f, near)
        draw.rect(Color(0xFFE0E0E0), 0f, ground, RunnerGame.WIDTH, 6f)
        draw.rect(Color(0xFF4A4A4A), 0f, ground + 6f, RunnerGame.WIDTH, RunnerGame.HEIGHT - ground - 6f)

        // She only appears on the first run, where the dino closes in as the score rises.
        val pose = RunnerGame.runawayPose(state)
        if (state.phase != RunnerPhase.UNLOCKED) {
            state.obstacles.forEach { obstacle ->
                draw.sprite(obstacleSprite(obstacle.kind), obstacle.x, ground, RunnerGame.OBSTACLE_PIXEL)
            }
        }
        if (!state.endless && catchSeconds < LUNGE_SECONDS) {
            val stride = if (pose.lift > 0f) 0 else ((state.activeSeconds + catchSeconds) * 11f).toInt() % 2
            draw.sprite(DinoSprites.runaway[stride], pose.x, ground - pose.lift, RunnerGame.RUNAWAY_PIXEL)
        }

        val pixel = RunnerGame.DINO_PIXEL
        val lunge = min(1f, catchSeconds / LUNGE_SECONDS)
        val left = RunnerGame.DINO_X + (pose.x - 46f - RunnerGame.DINO_X) * lunge
        val bottom = ground - state.dinoHeight * (1f - lunge) - sin(lunge * PI.toFloat()) * 34f
        val airborne = !state.onGround || lunge in .001f..0.999f
        val frame = if (airborne) dino.frames[1] else dino.running(state.activeSeconds)
        draw.sprite(frame, left, bottom, pixel)
        dino.drip?.let { (dripX, dripY) ->
            val top = bottom - frame.rows.size * pixel
            listOf(0f, 4f).forEach { offset ->
                val fall = ((state.activeSeconds + catchSeconds) * 9f + offset) % 8f
                val y = top + floor(dripY + fall) * pixel
                if (y < ground) draw.rect(BloodColors[0], left + (dripX - floor(fall / 3f)) * pixel, y, pixel, pixel)
            }
        }

        val splash = catchSeconds - LUNGE_SECONDS
        if (splash > 0f) {
            repeat(60) { index ->
                val angle = -PI.toFloat() * pixelNoise(index + 1)
                val force = (50f + 170f * pixelNoise(index + 200)) * pixel * splash
                val drop = (1 + (pixelNoise(index + 400) * 3f).toInt()) * pixel
                val x = pose.x + 4f * pixel + cos(angle) * force
                val y = min(ground - drop, ground - 9f * pixel + sin(angle) * force + 250f * pixel * splash * splash)
                draw.rect(BloodColors[index % BloodColors.size], x, y, drop, drop)
            }
        }
    }
}
