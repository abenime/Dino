package dev.dino.browser.onboarding

import android.animation.ValueAnimator
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import dev.dino.browser.game.DinoRunnerScreen
import dev.dino.browser.ui.pixel.BLOOD_COVERED_MS
import dev.dino.browser.ui.pixel.drawPixelBlood
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

@Composable
fun OnboardingScreen(
    state: AwakeningState,
    reduceMotion: Boolean,
    muteEffects: Boolean,
    onFirstGameFrame: () -> Unit,
    onThresholdReached: (reducedMotion: Boolean) -> Unit,
    onTransitionCompleted: () -> Unit,
    onTransitionFailed: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val systemReduced = !ValueAnimator.areAnimatorsEnabled()
    val useReducedMotion = reduceMotion || systemReduced
    val haptics = LocalHapticFeedback.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle

    Box(modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        DinoRunnerScreen(
            // Keeps the game clear of the status bar, camera cutout, and navigation bar.
            modifier = Modifier.safeDrawingPadding(),
            onFirstFrame = onFirstGameFrame,
            onUnlocked = { onThresholdReached(useReducedMotion) },
            reducedMotion = useReducedMotion,
        )
        if (state == AwakeningState.TRANSFORMATION) {
            AwakeningTransition(reducedMotion = useReducedMotion)
            LaunchedEffect(state, useReducedMotion, muteEffects, lifecycle) {
                try {
                    lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                        if (!useReducedMotion && !muteEffects) {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        }
                        delay(if (useReducedMotion) 180L else BLOOD_COVERED_MS + 400L)
                        onTransitionCompleted()
                    }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    onTransitionFailed()
                }
            }
        }
    }
}

@Composable
private fun AwakeningTransition(reducedMotion: Boolean) {
    val time = remember { Animatable(0f) }
    val duration = if (reducedMotion) 160 else BLOOD_COVERED_MS
    LaunchedEffect(reducedMotion) {
        time.snapTo(0f)
        time.animateTo(duration.toFloat(), tween(duration, easing = LinearEasing))
    }
    Canvas(Modifier.fillMaxSize()) {
        if (reducedMotion) drawRect(Color.Black.copy(alpha = time.value / duration)) else drawPixelBlood(time.value)
    }
    if (!reducedMotion && time.value >= BLOOD_COVERED_MS) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Dino is awake", color = Color.White, style = MaterialTheme.typography.headlineLarge)
        }
    }
}
