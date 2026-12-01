package dev.dino.browser.game

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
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
import androidx.compose.ui.graphics.drawscope.clipRect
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
import dev.dino.browser.ui.dino.drawSprite
import dev.dino.browser.ui.pixel.PixelShape
import dev.dino.browser.ui.pixel.BloodColors
import dev.dino.browser.ui.pixel.pixelNoise
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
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
    val state by runnerViewModel.state.collectAsStateWithLifecycle()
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

    LaunchedEffect(resumed, paused, state.phase) {
        if (!resumed || paused || state.phase == RunnerPhase.UNLOCKED) return@LaunchedEffect
        var previous = androidx.compose.runtime.withFrameNanos { it }
        while (currentCoroutineContext().isActive) {
            val now = androidx.compose.runtime.withFrameNanos { it }
            runnerViewModel.tick((now - previous) / 1_000_000_000f)
            previous = now
        }
    }

    LaunchedEffect(state.phase) {
        if (state.phase == RunnerPhase.UNLOCKED) {
            if (!reducedMotion) {
                catchSeconds.snapTo(0f)
                catchSeconds.animateTo(CATCH_SECONDS, tween((CATCH_SECONDS * 1_000).toInt(), easing = LinearEasing))
            }
            onUnlocked()
        }
    }

    Column(
        modifier = modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).padding(20.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Column(Modifier.weight(1f).padding(end = 12.dp)) {
                Text(if (state.endless) "Dino run" else "Catch her to wake the browser", style = MaterialTheme.typography.headlineSmall)
                Text(if (state.endless) "Best ${maxOf(state.best, state.displayedScore)}" else "Score 100 to catch her and open Dino.", style = MaterialTheme.typography.bodySmall)
            }
            Text(state.displayedScore.toString().padStart(3, '0'), style = MaterialTheme.typography.headlineSmall)
        }

        RunnerCanvas(
            state = state,
            catchSeconds = catchSeconds.value,
            onJump = runnerViewModel::jump,
            // Shrinks on short screens, so the buttons below always fit.
            modifier = Modifier.fillMaxWidth().weight(1f, fill = false).heightIn(max = 260.dp).fillMaxHeight(),
        )

        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
            Text(
                when (state.phase) {
                    RunnerPhase.HIT -> "Ouch! Getting back up…"
                    RunnerPhase.UNLOCKED -> "Caught her!"
                    RunnerPhase.RUNNING -> "Tap the scene to jump"
                },
                style = MaterialTheme.typography.labelLarge,
                color = if (state.phase == RunnerPhase.HIT) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onBackground,
            )
            Spacer(Modifier.size(12.dp))
            Button(shape = PixelShape.Small, onClick = runnerViewModel::jump, enabled = state.phase == RunnerPhase.RUNNING) { Text("Jump") }
            onClose?.let { close ->
                FilledTonalButton(shape = PixelShape.Small, onClick = close, modifier = Modifier.padding(top = 8.dp)) { Text("Close") }
            }
            AnimatedVisibility(state.canSkip && state.phase != RunnerPhase.UNLOCKED) {
                FilledTonalButton(shape = PixelShape.Small, onClick = runnerViewModel::skip, modifier = Modifier.padding(top = 8.dp)) {
                    Text("Skip")
                }
            }
        }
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

@Composable
private fun RunnerCanvas(state: RunnerState, catchSeconds: Float, onJump: () -> Unit, modifier: Modifier = Modifier) {
    val sky = Color(0xFF202020)
    val far = Color(0xFF2D2D2D)
    val near = Color(0xFF3E3E3E)
    val star = Color(0xFF9E9E9E)
    val dino = DinoSprites.dino("tyrannosaurus")
    Canvas(
        modifier = modifier
            .semantics { contentDescription = "Runner game. Score ${state.displayedScore}. ${state.deaths} deaths." }
            .pointerInput(Unit) { detectTapGestures { onJump() } },
    ) {
        // Whole device pixels keep every art pixel square and seam-free.
        val pixel = floor(size.width / 130f).coerceAtLeast(1f)
        val block = pixel * 5f
        val ground = floor(size.height * .78f)
        drawRect(sky)
        listOf(.08f to .12f, .22f to .3f, .37f to .08f, .52f to .24f, .64f to .1f, .93f to .34f).forEach { (x, y) ->
            drawRect(star, Offset(floor(size.width * x), floor(size.height * y)), Size(pixel, pixel))
        }
        drawSprite(Moon, Offset(size.width * .76f, size.height * .08f), pixel * 2f)

        fun hills(heights: List<Int>, speed: Float, color: Color) {
            val offset = state.activeSeconds * speed * pixel
            val first = (offset / block).toInt()
            val shift = floor(offset % block)
            for (column in 0..(size.width / block).toInt() + 1) {
                val height = heights[(first + column) % heights.size] * block
                drawRect(color, Offset(column * block - shift, ground - height), Size(block, height))
            }
        }
        clipRect {
            hills(FarHills, 4f, far)
            hills(NearHills, 10f, near)
            drawRect(Color(0xFFE0E0E0), Offset(0f, ground), Size(size.width, pixel * 2f))
            drawRect(Color(0xFF4A4A4A), Offset(0f, ground + pixel * 2f), Size(size.width, size.height))

            // Sprites are a little smaller than the scenery's pixels.
            val art = floor(pixel * .8f).coerceAtLeast(1f)
            val small = floor(art * .67f).coerceAtLeast(1f)

            // She only appears on the first run, where the dino closes in as the score rises.
            val chase = min(1f, state.score / RunnerGame.UNLOCK_SCORE)
            val runawayX = size.width * (.66f - .27f * chase)
            var runawayLift = 0f
            if (state.phase != RunnerPhase.UNLOCKED) {
                state.obstacles.forEach { obstacle ->
                    val sprite = obstacleSprite(obstacle.kind)
                    val x = obstacle.x * size.width
                    val middle = x + sprite.rows.maxOf { it.length } * art / 2f
                    val distance = abs(middle - (runawayX + 7f * small)) / (size.width * .16f)
                    runawayLift = max(runawayLift, 34f * art * (1f - distance * distance))
                    drawSprite(sprite, Offset(x, ground - sprite.rows.size * art), art)
                }
            }
            if (!state.endless && catchSeconds < LUNGE_SECONDS) {
                val stride = if (runawayLift > 0f) 0 else ((state.activeSeconds + catchSeconds) * 11f).toInt() % 2
                val runaway = DinoSprites.runaway[stride]
                drawSprite(runaway, Offset(runawayX, ground - runaway.rows.size * small - runawayLift), small)
            }

            // The collision zone spans 12-29% of the width, so the sprite sits over it.
            val lunge = min(1f, catchSeconds / LUNGE_SECONDS)
            val jump = state.dinoHeight * size.height * 1.6f
            val start = size.width * .13f
            val left = floor(start + (runawayX - 18f * art - start) * lunge)
            val top = floor(ground - 20f * art - jump * (1f - lunge) - sin(lunge * PI.toFloat()) * 14f * art)
            val airborne = state.dinoHeight > 0f || lunge in .001f..0.999f
            val frame = if (airborne) dino.frames[1] else dino.running(state.activeSeconds)
            drawSprite(frame, Offset(left, top), art)
            dino.drip?.let { (dripX, dripY) ->
                listOf(0f, 4f).forEach { offset ->
                    val fall = ((state.activeSeconds + catchSeconds) * 9f + offset) % 8f
                    val y = top + floor(dripY + fall) * art
                    if (y < ground) {
                        drawRect(BloodColors[0], Offset(left + (dripX - floor(fall / 3f)) * art, y), Size(art, art))
                    }
                }
            }

            val splash = catchSeconds - LUNGE_SECONDS
            if (splash > 0f) {
                repeat(60) { index ->
                    val angle = -PI.toFloat() * pixelNoise(index + 1)
                    val force = (50f + 170f * pixelNoise(index + 200)) * art * splash
                    val drop = (1 + (pixelNoise(index + 400) * 3f).toInt()) * art
                    val x = runawayX + 4f * art + cos(angle) * force
                    val y = min(ground - drop, ground - 9f * art + sin(angle) * force + 250f * art * splash * splash)
                    drawRect(BloodColors[index % BloodColors.size], Offset(floor(x), floor(y)), Size(drop, drop))
                }
            }
        }
    }
}
