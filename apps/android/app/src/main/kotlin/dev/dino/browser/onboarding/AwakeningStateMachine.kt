package dev.dino.browser.onboarding

enum class AwakeningState(val wireValue: String) {
    GAME("game"),
    TRANSFORMATION("transformation"),
    BROWSER("browser");

    companion object {
        fun fromWire(value: String): AwakeningState? = entries.firstOrNull { it.wireValue == value }
    }
}

enum class AwakeningVisual(val wireValue: String) {
    SHORT_CROSSFADE("short-crossfade"),
}

sealed interface AwakeningEvent {
    data class ScoreChanged(val score: Int, val reducedMotion: Boolean = false) : AwakeningEvent
    data class Launch(val onboardingComplete: Boolean) : AwakeningEvent
    data object TransitionCompleted : AwakeningEvent
    data object TransitionFailed : AwakeningEvent
    data object ReplayRequested : AwakeningEvent
    data object Suspended : AwakeningEvent
}

data class AwakeningResult(
    val state: AwakeningState,
    val persistOnboardingComplete: Boolean = false,
    val visual: AwakeningVisual? = null,
    val retainExistingCompletion: Boolean = false,
)

object AwakeningStateMachine {
    const val SCORE_THRESHOLD = 100
    const val MAX_SCORE = 1_000_000

    fun reduce(from: AwakeningState, event: AwakeningEvent): AwakeningResult {
        val unchanged = AwakeningResult(from)
        return when (event) {
            is AwakeningEvent.ScoreChanged -> {
                require(event.score in 0..MAX_SCORE)
                if (from != AwakeningState.GAME || event.score < SCORE_THRESHOLD) unchanged
                else AwakeningResult(
                    state = AwakeningState.TRANSFORMATION,
                    visual = if (event.reducedMotion) AwakeningVisual.SHORT_CROSSFADE else null,
                )
            }
            is AwakeningEvent.Launch -> {
                if (from == AwakeningState.GAME && event.onboardingComplete) AwakeningResult(AwakeningState.BROWSER)
                else unchanged
            }
            AwakeningEvent.TransitionCompleted -> {
                if (from == AwakeningState.TRANSFORMATION) {
                    AwakeningResult(AwakeningState.BROWSER, persistOnboardingComplete = true)
                } else unchanged
            }
            AwakeningEvent.TransitionFailed -> {
                if (from == AwakeningState.TRANSFORMATION) AwakeningResult(AwakeningState.GAME) else unchanged
            }
            AwakeningEvent.ReplayRequested -> {
                if (from == AwakeningState.BROWSER) {
                    AwakeningResult(AwakeningState.GAME, retainExistingCompletion = true)
                } else unchanged
            }
            AwakeningEvent.Suspended -> unchanged
        }
    }
}
