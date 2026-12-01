package dev.dino.browser.game

import kotlin.math.max
import kotlin.math.min

enum class RunnerPhase { RUNNING, HIT, UNLOCKED }

data class RunnerState(
    val score: Float = 0f,
    val deaths: Int = 0,
    val activeSeconds: Float = 0f,
    val dinoHeight: Float = 0f,
    val verticalVelocity: Float = 0f,
    val obstacleX: Float = 1.05f,
    val phase: RunnerPhase = RunnerPhase.RUNNING,
    val hitSecondsRemaining: Float = 0f,
    /** Free play: no finish line, and each hit starts a new score. */
    val endless: Boolean = false,
    val best: Int = 0,
    /** Counts obstacles so each one can look different. */
    val obstacleIndex: Int = 0,
) {
    val displayedScore: Int get() = if (endless) score.toInt() else min(100, score.toInt())
    val canSkip: Boolean get() = !endless && (deaths >= 3 || activeSeconds >= 60f)
}

object RunnerGame {
    const val UNLOCK_SCORE = 100f
    /** Nothing new appears after this on the first run, so the final chase is clear. */
    const val FINAL_CHASE_SCORE = 88f
    private const val OBSTACLE_START = 1.05f
    private const val OBSTACLE_PARKED = 4f
    private const val SCORE_PER_SECOND = 4f
    private const val GRAVITY = 3.2f
    private const val JUMP_VELOCITY = 1.28f
    private const val OBSTACLE_SPEED = 0.42f
    private const val HIT_DURATION = 0.7f

    fun tick(current: RunnerState, elapsedSeconds: Float): RunnerState {
        if (current.phase == RunnerPhase.UNLOCKED) return current
        val dt = elapsedSeconds.coerceIn(0f, 0.05f)
        if (dt == 0f) return current

        val activeTime = current.activeSeconds + dt
        if (current.phase == RunnerPhase.HIT) {
            val remaining = current.hitSecondsRemaining - dt
            return if (remaining <= 0f) {
                current.copy(
                    score = if (current.endless) 0f else current.score,
                    activeSeconds = activeTime,
                    dinoHeight = 0f,
                    verticalVelocity = 0f,
                    obstacleX = 1.05f,
                    phase = RunnerPhase.RUNNING,
                    hitSecondsRemaining = 0f,
                )
            } else current.copy(activeSeconds = activeTime, hitSecondsRemaining = remaining)
        }

        var velocity = current.verticalVelocity - GRAVITY * dt
        var height = current.dinoHeight + velocity * dt
        if (height <= 0f) {
            height = 0f
            velocity = 0f
        }

        var obstacle = current.obstacleX - OBSTACLE_SPEED * dt
        var obstacleIndex = current.obstacleIndex
        if (obstacle < -0.12f) {
            obstacle = if (!current.endless && current.score >= FINAL_CHASE_SCORE) OBSTACLE_PARKED else OBSTACLE_START
            obstacleIndex += 1
        }

        val collides = obstacle in 0.12f..0.29f && height < 0.16f
        if (collides) {
            return current.copy(
                activeSeconds = activeTime,
                deaths = current.deaths + 1,
                dinoHeight = height,
                verticalVelocity = velocity,
                obstacleX = obstacle,
                phase = RunnerPhase.HIT,
                hitSecondsRemaining = HIT_DURATION,
                best = max(current.best, current.displayedScore),
            )
        }

        val nextScore = current.score + SCORE_PER_SECOND * dt
        val score = if (current.endless) nextScore else min(UNLOCK_SCORE, nextScore)
        return current.copy(
            score = score,
            activeSeconds = activeTime,
            dinoHeight = max(0f, height),
            verticalVelocity = velocity,
            obstacleX = obstacle,
            obstacleIndex = obstacleIndex,
            phase = if (!current.endless && score >= UNLOCK_SCORE) RunnerPhase.UNLOCKED else RunnerPhase.RUNNING,
        )
    }

    fun jump(current: RunnerState): RunnerState {
        if (current.phase != RunnerPhase.RUNNING || current.dinoHeight > 0.025f) return current
        return current.copy(verticalVelocity = JUMP_VELOCITY)
    }

    fun skip(current: RunnerState): RunnerState =
        if (current.canSkip) current.copy(phase = RunnerPhase.UNLOCKED) else current
}
