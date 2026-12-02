package dev.dino.browser.game

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

enum class RunnerPhase { RUNNING, HIT, UNLOCKED }

/**
 * Obstacles, with their drawn size in game units. The numbers are how often each one appears,
 * relative to the others, at levels 1 to 5.
 */
enum class ObstacleKind(val width: Float, val height: Float, private vararg val weights: Int) {
    SKULLS(51f, 36f, 34, 22, 14, 8, 6),
    HAND(39f, 54f, 33, 24, 18, 12, 10),
    GRAVE(42f, 63f, 33, 24, 18, 14, 12),
    TREE(42f, 75f, 0, 30, 22, 20, 16),
    TENTACLE(45f, 60f, 0, 0, 28, 20, 18),
    COFFIN(66f, 45f, 0, 0, 0, 26, 16),
    REAPER(51f, 75f, 0, 0, 0, 0, 22);

    fun weightAt(level: Int): Int = weights[level]
}

/** [x] is the left edge, in game units. */
data class RunnerObstacle(val x: Float, val kind: ObstacleKind = ObstacleKind.SKULLS)

data class RunnerState(
    val score: Float = 0f,
    val deaths: Int = 0,
    val activeSeconds: Float = 0f,
    /** How far the dino's feet are above the ground, in game units. */
    val dinoHeight: Float = 0f,
    /** Upward speed in game units per second. */
    val verticalVelocity: Float = 0f,
    /** A tap just before landing still counts for this many seconds. */
    val jumpBuffer: Float = 0f,
    val jumps: Int = 0,
    /** Ground covered so far, so the scenery scrolls at the same pace as the obstacles. */
    val distance: Float = 0f,
    val obstacles: List<RunnerObstacle> = emptyList(),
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
    val onGround: Boolean get() = dinoHeight <= 0.5f
}

/** Where the runaway is on the first run. [lift] is how high she jumps. */
data class RunawayPose(val x: Float, val lift: Float)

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

/**
 * The same rules as the desktop game. Everything is measured in game units, and the screen
 * scales them, so what you see is exactly what can hit you on any phone.
 */
object RunnerGame {
    const val WIDTH = 800f
    const val HEIGHT = 400f
    const val GROUND = 320f
    const val DINO_X = 60f
    /** Size of one sprite pixel, in game units. */
    const val DINO_PIXEL = 2.5f
    const val OBSTACLE_PIXEL = 3f
    const val RUNAWAY_PIXEL = 1.5f

    /** The part of the dino that can be hit: its body, not the tip of its tail or nose. */
    const val HIT_LEFT = DINO_X + 24f
    const val HIT_WIDTH = 44f
    const val HIT_HEIGHT = 46f

    /**
     * Hidden difficulty levels. Each starts at the speed and gap where the last one ended.
     * A jump lasts 0.73 seconds, so gaps must stay longer than that to be beatable.
     */
    private val levels = listOf(
        // Starts at the old Android game's pace, which felt right on phones, then follows the desktop game.
        Level(0f, 100f, 340f, 400f, 1.55f, 1.05f, .72f),
        Level(100f, 300f, 400f, 480f, 1.05f, .96f, .6f),
        Level(300f, 600f, 480f, 560f, .96f, .88f, .5f),
        Level(600f, 1_000f, 560f, 640f, .88f, .82f, .4f),
        Level(1_000f, 1_500f, 640f, 720f, .82f, .77f, .3f),
    )

    const val FIRST_GAP = 1.6f
    const val UNLOCK_SCORE = 100f
    /** Nothing new appears after this on the first run, so the final chase is clear. */
    const val FINAL_CHASE_SCORE = 88f
    const val SPAWN_X = WIDTH + 30f
    const val JUMP_VELOCITY = 650f
    const val GRAVITY = 1_780f
    private const val SCORE_PER_SECOND = 4f
    private const val HIT_DURATION = 0.7f
    private const val JUMP_BUFFER = 0.12f
    private const val AFTER_HIT_GAP = 1.2f
    const val RUNAWAY_WIDTH = 21f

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

    /** True when the dino's body overlaps the obstacle. Matches the desktop game's hit boxes. */
    fun hits(dinoHeight: Float, obstacle: RunnerObstacle): Boolean {
        val left = obstacle.x + 5f
        val right = obstacle.x + obstacle.kind.width - 5f
        val overlapsSideways = HIT_LEFT < right && HIT_LEFT + HIT_WIDTH > left
        // Its top few units are rounded, so a jump that just clears it counts.
        val overlapsUpward = dinoHeight < obstacle.kind.height - 4f
        return overlapsSideways && overlapsUpward
    }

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
                    jumpBuffer = 0f,
                    obstacles = emptyList(),
                    spawnIn = AFTER_HIT_GAP,
                    phase = RunnerPhase.RUNNING,
                    hitSecondsRemaining = 0f,
                )
            } else current.copy(activeSeconds = activeTime, hitSecondsRemaining = remaining)
        }

        var velocity = current.verticalVelocity
        var buffer = max(0f, current.jumpBuffer)
        var jumps = current.jumps
        if (buffer > 0f && current.onGround) {
            velocity = JUMP_VELOCITY
            buffer = 0f
            jumps++
        } else {
            buffer = max(0f, buffer - dt)
        }
        velocity -= GRAVITY * dt
        var height = current.dinoHeight + velocity * dt
        if (height <= 0f) {
            height = 0f
            velocity = 0f
        }

        val speed = speedAt(current.score)
        var obstacles = current.obstacles
            .map { it.copy(x = it.x - speed * dt) }
            .filter { it.x + it.kind.width > -20f }
        var spawnIn = current.spawnIn - dt
        var rng = current.rng
        if (spawnIn <= 0f && (current.endless || current.score < FINAL_CHASE_SCORE)) {
            rng = nextRandom(rng)
            obstacles = obstacles + RunnerObstacle(SPAWN_X, pickObstacle(current.score, unit(rng)))
            rng = nextRandom(rng)
            spawnIn = gapAt(current.score) + unit(rng) * levels[levelAt(current.score)].jitter
        }

        if (obstacles.any { hits(height, it) }) {
            return current.copy(
                activeSeconds = activeTime,
                deaths = current.deaths + 1,
                dinoHeight = height,
                verticalVelocity = velocity,
                jumpBuffer = 0f,
                jumps = jumps,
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
            dinoHeight = height,
            verticalVelocity = velocity,
            jumpBuffer = buffer,
            jumps = jumps,
            distance = current.distance + speed * dt,
            obstacles = obstacles,
            spawnIn = spawnIn,
            rng = rng,
            phase = if (!current.endless && score >= UNLOCK_SCORE) RunnerPhase.UNLOCKED else RunnerPhase.RUNNING,
        )
    }

    /** Jumps on the next frame, or as soon as the dino lands if it is just about to. */
    fun jump(current: RunnerState): RunnerState {
        if (current.phase != RunnerPhase.RUNNING) return current
        return current.copy(jumpBuffer = JUMP_BUFFER)
    }

    fun skip(current: RunnerState): RunnerState =
        if (current.canSkip) current.copy(phase = RunnerPhase.UNLOCKED) else current

    /** She clears every obstacle while the dino closes in. */
    fun runawayPose(state: RunnerState): RunawayPose {
        val x = 285f - min(state.score, UNLOCK_SCORE) / UNLOCK_SCORE * 135f
        val center = x + RUNAWAY_WIDTH / 2f
        val reach = speedAt(state.score) * 0.34f
        var lift = 0f
        for (obstacle in state.obstacles) {
            val distance = abs(obstacle.x + obstacle.kind.width / 2f - center) / reach
            lift = max(lift, 110f * (1f - distance * distance))
        }
        return RunawayPose(x, lift)
    }
}
