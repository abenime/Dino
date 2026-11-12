package dev.dino.browser.onboarding

import android.animation.ValueAnimator
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import dev.dino.browser.game.DinoRunnerScreen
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

    Box(modifier.fillMaxSize()) {
        DinoRunnerScreen(
            onFirstFrame = onFirstGameFrame,
            onUnlocked = { onThresholdReached(useReducedMotion) },
        )
        if (state == AwakeningState.TRANSFORMATION) {
            AwakeningTransition(reducedMotion = useReducedMotion)
            LaunchedEffect(state, useReducedMotion, muteEffects, lifecycle) {
                try {
                    lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                        if (!useReducedMotion && !muteEffects) {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        }
                        delay(if (useReducedMotion) 180 else 1_150)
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
    val progress = remember { Animatable(0f) }
    LaunchedEffect(reducedMotion) {
        progress.snapTo(0f)
        progress.animateTo(1f, tween(if (reducedMotion) 160 else 1_050))
    }
    val primary = MaterialTheme.colorScheme.primary
    Canvas(Modifier.fillMaxSize().background(Color.Transparent)) {
        if (reducedMotion) {
            drawRect(Color.Black.copy(alpha = progress.value))
            return@Canvas
        }
        val p = progress.value
        if (p < .16f) {
            val flashes = ((p * 100).toInt() % 2 == 0)
            drawRect((if (flashes) primary else Color.Black).copy(alpha = .72f))
        }
        val radius = size.maxDimension * (p * 1.35f)
        drawCircle(Color.Black, radius = radius, center = Offset(size.width * .66f, size.height * .56f))
        if (p in .12f..0.72f) {
            val scale = 1f + p * 5f
            val width = size.width * .16f * scale
            val height = width * .72f
            val left = size.width * .55f - width / 2
            val top = size.height * .52f - height / 2
            drawRect(primary, Offset(left, top + height * .22f), Size(width * .72f, height * .72f))
            drawRect(primary, Offset(left + width * .42f, top), Size(width * .58f, height * .42f))
            drawRect(Color.Black, Offset(left + width * .75f, top + height * .1f), Size(width * .08f, height * .08f))
        }
    }
    if (!reducedMotion && progress.value in .15f..0.6f) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Text(
                "DINO IS AWAKE",
                color = primary,
                fontSize = 18.sp,
                modifier = Modifier.graphicsLayer {
                    translationX = if ((progress.value * 30).toInt() % 2 == 0) 8f else -8f
                },
            )
        }
    }
}
