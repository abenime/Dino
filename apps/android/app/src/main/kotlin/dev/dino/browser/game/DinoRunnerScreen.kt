package dev.dino.browser.game

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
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
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive

class RunnerViewModel : ViewModel() {
    private val _state = MutableStateFlow(RunnerState())
    val state: StateFlow<RunnerState> = _state.asStateFlow()

    fun tick(seconds: Float) { _state.value = RunnerGame.tick(_state.value, seconds) }
    fun jump() { _state.value = RunnerGame.jump(_state.value) }
    fun skip() { _state.value = RunnerGame.skip(_state.value) }
}

@Composable
fun DinoRunnerScreen(
    onFirstFrame: () -> Unit,
    onUnlocked: () -> Unit,
    modifier: Modifier = Modifier,
    runnerViewModel: RunnerViewModel = viewModel(),
) {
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

    LaunchedEffect(Unit) {
        androidx.compose.runtime.withFrameNanos { }
        onFirstFrame()
    }

    LaunchedEffect(resumed, state.phase) {
        if (!resumed || state.phase == RunnerPhase.UNLOCKED) return@LaunchedEffect
        var previous = androidx.compose.runtime.withFrameNanos { it }
        while (currentCoroutineContext().isActive) {
            val now = androidx.compose.runtime.withFrameNanos { it }
            runnerViewModel.tick((now - previous) / 1_000_000_000f)
            previous = now
        }
    }

    LaunchedEffect(state.phase) {
        if (state.phase == RunnerPhase.UNLOCKED) onUnlocked()
    }

    Column(
        modifier = modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).padding(20.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Column {
                Text("DINO BOOT SEQUENCE", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
                Text("Reach 100 to wake the browser", style = MaterialTheme.typography.bodySmall)
            }
            Text(state.displayedScore.toString().padStart(3, '0'), style = MaterialTheme.typography.headlineSmall)
        }

        RunnerCanvas(
            state = state,
            onJump = runnerViewModel::jump,
            modifier = Modifier.fillMaxWidth().height(260.dp),
        )

        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
            Text(
                when (state.phase) {
                    RunnerPhase.HIT -> "SIGNAL LOST · deaths ${state.deaths}/3"
                    RunnerPhase.UNLOCKED -> "AWAKENING…"
                    RunnerPhase.RUNNING -> "Tap anywhere to jump"
                },
                style = MaterialTheme.typography.labelLarge,
                color = if (state.phase == RunnerPhase.HIT) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onBackground,
            )
            Spacer(Modifier.size(12.dp))
            Button(onClick = runnerViewModel::jump, enabled = state.phase == RunnerPhase.RUNNING) { Text("JUMP") }
            AnimatedVisibility(state.canSkip && state.phase != RunnerPhase.UNLOCKED) {
                OutlinedButton(onClick = runnerViewModel::skip, modifier = Modifier.padding(top = 8.dp)) {
                    Text("SKIP AWAKENING")
                }
            }
        }
    }
}

@Composable
private fun RunnerCanvas(state: RunnerState, onJump: () -> Unit, modifier: Modifier = Modifier) {
    val primary = MaterialTheme.colorScheme.primary
    val surface = MaterialTheme.colorScheme.surface
    val grid = MaterialTheme.colorScheme.outlineVariant
    val danger = MaterialTheme.colorScheme.error
    Canvas(
        modifier = modifier
            .semantics { contentDescription = "Runner game. Score ${state.displayedScore}. ${state.deaths} deaths." }
            .pointerInput(Unit) { detectTapGestures { onJump() } },
    ) {
        drawRect(surface)
        val cell = size.width / 20f
        var x = 0f
        while (x < size.width) {
            drawLine(grid.copy(alpha = .18f), Offset(x, 0f), Offset(x, size.height), 1f)
            x += cell
        }
        val ground = size.height * .78f
        drawLine(primary.copy(alpha = .65f), Offset(0f, ground), Offset(size.width, ground), 4f)

        val dinoW = size.width * .115f
        val dinoH = dinoW * .82f
        val dinoX = size.width * .15f
        val jumpPixels = state.dinoHeight * size.height * 1.6f
        val dinoY = ground - dinoH - jumpPixels
        val bodyColor = if (state.phase == RunnerPhase.HIT) danger else primary
        drawRect(bodyColor, Offset(dinoX, dinoY + dinoH * .28f), Size(dinoW * .72f, dinoH * .72f))
        drawRect(bodyColor, Offset(dinoX + dinoW * .45f, dinoY), Size(dinoW * .55f, dinoH * .45f))
        drawRect(surface, Offset(dinoX + dinoW * .78f, dinoY + dinoH * .12f), Size(dinoW * .08f, dinoH * .08f))
        drawRect(bodyColor, Offset(dinoX - dinoW * .28f, dinoY + dinoH * .48f), Size(dinoW * .35f, dinoH * .18f))
        drawRect(bodyColor, Offset(dinoX + dinoW * .12f, dinoY + dinoH * .82f), Size(dinoW * .18f, dinoH * .3f))
        drawRect(bodyColor, Offset(dinoX + dinoW * .52f, dinoY + dinoH * .82f), Size(dinoW * .18f, dinoH * .3f))

        val obstacleX = state.obstacleX * size.width
        drawRect(danger, Offset(obstacleX, ground - dinoH * .62f), Size(dinoW * .34f, dinoH * .62f))
        drawRect(danger, Offset(obstacleX - dinoW * .14f, ground - dinoH * .42f), Size(dinoW * .62f, dinoH * .15f))
    }
}
