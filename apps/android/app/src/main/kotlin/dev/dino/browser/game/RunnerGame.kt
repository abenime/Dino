package dev.dino.browser.game

import kotlin.math.max
import kotlin.math.min

enum class RunnerPhase { RUNNING, HIT, UNLOCKED }

/** The numbers are how often each one appears, relative to the others, at levels 1 to 5. */
enum class ObstacleKind(private vararg val weights: Int) {
    SKULLS(34, 22, 14, 8, 6),
    HAND(33, 24, 18, 12, 10),
    GRAVE(33, 24, 18, 14, 12),
    TREE(0, 30, 22, 20, 16),
    TENTACLE(0, 0, 28, 20, 18),
    COFFIN(0, 0, 0, 26, 16),
    REAPER(0, 0, 0, 0, 22);

    fun weightAt(level: Int): Int = weights[level]
}

/** [x] is the left edge as a share of the game's width. */
data class RunnerObstacle(val x: Float, val kind: ObstacleKind = ObstacleKind.SKULLS)

data class RunnerState(
    val score: Float = 0f,
    val deaths: Int = 0,
    val activeSeconds: Float = 0f,
    val dinoHeight: Float = 0f,
    val verticalVelocity: Float = 0f,
    val obstacles: List<RunnerObstacle> = listOf(RunnerObstacle(RunnerGame.OBSTACLE_START)),
    val spawnIn: Float = RunnerGame.FIRST_GAP,
    val phase: RunnerPhase = RunnerPhase.RUNNING,
    val hitSecondsRemaining: Float = 0f,
    /** Free play: no finish line, and each hit starts a new score. */
    val endless: Boolean = false,
    val best: Int = 0,
    val rng: Int = 0x2545F491,
) {
    val displayedScore: Int get() = if (endless) score.toInt() else min(100, score.toInt())
    val canSkip: Boolean get() = !endless && (deaths >= 3 || activeSeconds >= 60f)
}

/** Values at the start and end of a level. Gaps are the shortest wait between obstacles, in seconds. */
private class Level(
    val from: Float,
    val to: Float,
    val startSpeed: Float,
    val endSpeed: Float,
    val startGap: Float,
    val endGap: Float,
    val jitter: Float,
)

object RunnerGame {
    /**
     * Hidden difficulty levels. Each starts at the speed and gap where the last one ended.
     * A jump lasts 0.8 seconds, so gaps must stay longer than that to be beatable.
     */
    private val levels = listOf(
        Level(0f, 100f, .42f, .50f, 2.4f, 1.9f, .5f),
        Level(100f, 300f, .50f, .58f, 1.9f, 1.65f, .45f),
        Level(300f, 600f, .58f, .66f, 1.65f, 1.4f, .4f),
        Level(600f, 1_000f, .66f, .74f, 1.4f, 1.2f, .35f),
        Level(1_000f, 1_500f, .74f, .82f, 1.2f, 1.05f, .3f),
    )

    const val OBSTACLE_START = 1.05f
    const val FIRST_GAP = 2.4f
    const val UNLOCK_SCORE = 100f
    /** Nothing new appears after this on the first run, so the final chase is clear. */
    const val FINAL_CHASE_SCORE = 88f
    private const val OBSTACLE_END = -0.2f
    private const val SCORE_PER_SECOND = 4f
    private const val GRAVITY = 3.2f
    private const val JUMP_VELOCITY = 1.28f
    private const val HIT_DURATION = 0.7f

    /** Level 1 is index 0. */
    fun levelAt(score: Float): Int = levels.indexOfLast { score >= it.from }.coerceAtLeast(0)

    fun speedAt(score: Float): Float = ramp(score) { it.startSpeed to it.endSpeed }

    fun gapAt(score: Float): Float = ramp(score) { it.startGap to it.endGap }

    private fun ramp(score: Float, values: (Level) -> Pair<Float, Float>): Float {
        val level = levels[levelAt(score)]
        val (start, end) = values(level)
        return start + (end - start) * ((score - level.from) / (level.to - level.from)).coerceIn(0f, 1f)
    }

    /** Picks a weighted obstacle for the current score. [roll] is from 0 up to 1. */
    fun pickObstacle(score: Float, roll: Float): ObstacleKind {
        val level = levelAt(score)
        val choices = ObstacleKind.entries.filter { it.weightAt(level) > 0 }
        var remaining = roll * choices.sumOf { it.weightAt(level) }
        return choices.firstOrNull { kind ->
            remaining -= kind.weightAt(level)
            remaining < 0f
        } ?: choices.last()
    }

    private fun nextRandom(seed: Int): Int {
        var value = seed
        value = value xor (value shl 13)
        value = value xor (value ushr 17)
        return value xor (value shl 5)
    }

    private fun unit(value: Int): Float = (value ushr 8) / 16_777_216f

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
                    obstacles = listOf(RunnerObstacle(OBSTACLE_START)),
                    spawnIn = gapAt(if (current.endless) 0f else current.score),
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

        val travelled = speedAt(current.score) * dt
        var obstacles = current.obstacles.map { it.copy(x = it.x - travelled) }.filter { it.x > OBSTACLE_END }
        var spawnIn = current.spawnIn - dt
        var rng = current.rng
        if (spawnIn <= 0f && (current.endless || current.score < FINAL_CHASE_SCORE)) {
            rng = nextRandom(rng)
            obstacles = obstacles + RunnerObstacle(OBSTACLE_START, pickObstacle(current.score, unit(rng)))
            rng = nextRandom(rng)
            spawnIn = gapAt(current.score) + unit(rng) * levels[levelAt(current.score)].jitter
        }

        val collides = height < 0.16f && obstacles.any { it.x in 0.12f..0.29f }
        if (collides) {
            return current.copy(
                activeSeconds = activeTime,
                deaths = current.deaths + 1,
                dinoHeight = height,
                verticalVelocity = velocity,
                obstacles = obstacles,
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
            obstacles = obstacles,
            spawnIn = spawnIn,
            rng = rng,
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
