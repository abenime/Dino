package dev.dino.browser.game

import dev.dino.browser.ui.dino.DinoSprites
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RunnerGameTest {
    private val step = 1f / 60f

    /** Runs frames until the dino lands again, and returns every state on the way. */
    private fun jumpFrom(start: RunnerState): List<RunnerState> {
        var state = RunnerGame.tick(RunnerGame.jump(start), step)
        val frames = mutableListOf(state)
        while (!state.onGround && state.phase == RunnerPhase.RUNNING) {
            state = RunnerGame.tick(state, step)
            frames += state
        }
        return frames
    }

    @Test
    fun `a tap jumps on the next frame, and only from the ground`() {
        val jumped = RunnerGame.tick(RunnerGame.jump(RunnerState()), step)
        assertTrue(jumped.dinoHeight > 0f)
        assertEquals(1, jumped.jumps)
        // Tapping again in the air does not jump again before landing.
        val airborne = RunnerGame.tick(RunnerGame.jump(jumped), step)
        assertTrue(airborne.verticalVelocity < jumped.verticalVelocity)
        assertEquals(RunnerState(phase = RunnerPhase.HIT), RunnerGame.jump(RunnerState(phase = RunnerPhase.HIT)))
    }

    @Test
    fun `a tap just before landing jumps again right away`() {
        val frames = jumpFrom(RunnerState())
        val nearlyDown = frames[frames.size - 3]
        var state = RunnerGame.jump(nearlyDown)
        repeat(4) { state = RunnerGame.tick(state, step) }
        assertEquals(2, state.jumps)
        assertTrue(state.dinoHeight > 0f)
    }

    @Test
    fun `a jump lasts about 0_73 seconds and goes about 113 units high`() {
        val frames = jumpFrom(RunnerState())
        assertEquals(.73f, frames.size * step, .03f)
        assertEquals(113f, frames.maxOf { it.dinoHeight }, 3f)
    }

    @Test
    fun `hit boxes match the drawn obstacles`() {
        val sprites = mapOf(
            ObstacleKind.SKULLS to DinoSprites.skulls,
            ObstacleKind.HAND to DinoSprites.hand,
            ObstacleKind.GRAVE to DinoSprites.grave,
            ObstacleKind.TREE to DinoSprites.tree,
            ObstacleKind.TENTACLE to DinoSprites.tentacle,
            ObstacleKind.COFFIN to DinoSprites.coffin,
            ObstacleKind.REAPER to DinoSprites.reaper,
        )
        for ((kind, frames) in sprites) {
            val rows = frames.first().rows
            assertEquals(kind.name, rows.maxOf { it.length } * RunnerGame.OBSTACLE_PIXEL, kind.width, 0f)
            assertEquals(kind.name, rows.size * RunnerGame.OBSTACLE_PIXEL, kind.height, 0f)
        }
        val dino = DinoSprites.dino("tyrannosaurus").frames.first().rows
        // The hit box sits inside the drawn dino.
        assertTrue(RunnerGame.HIT_LEFT + RunnerGame.HIT_WIDTH <= RunnerGame.DINO_X + dino.maxOf { it.length } * RunnerGame.DINO_PIXEL)
        assertTrue(RunnerGame.HIT_HEIGHT <= dino.size * RunnerGame.DINO_PIXEL)
    }

    @Test
    fun `touching an obstacle on the ground is a hit, and clearing it is not`() {
        for (kind in ObstacleKind.entries) {
            val obstacle = RunnerObstacle(RunnerGame.HIT_LEFT, kind)
            assertTrue(kind.name, RunnerGame.hits(0f, obstacle))
            assertFalse(kind.name, RunnerGame.hits(kind.height, obstacle))
            // Just in front of the dino, or just behind it, is not a hit.
            assertFalse(kind.name, RunnerGame.hits(0f, obstacle.copy(x = RunnerGame.HIT_LEFT + RunnerGame.HIT_WIDTH - 4f)))
            assertFalse(kind.name, RunnerGame.hits(0f, obstacle.copy(x = RunnerGame.HIT_LEFT - kind.width + 4f)))
        }
    }

    @Test
    fun `jumping close to an obstacle still clears it`() {
        for (kind in ObstacleKind.entries) {
            for (speedScore in listOf(0f, 1_500f)) {
                val speed = RunnerGame.speedAt(speedScore)
                // Jump when the obstacle is a fifth of a second from the dino.
                val x = RunnerGame.HIT_LEFT + RunnerGame.HIT_WIDTH + speed * .2f
                var state = RunnerState(score = speedScore, endless = true, obstacles = listOf(RunnerObstacle(x, kind)), spawnIn = 99f)
                state = RunnerGame.jump(state)
                repeat(60) { state = RunnerGame.tick(state, step) }
                assertEquals("$kind at score $speedScore", RunnerPhase.RUNNING, state.phase)
            }
        }
    }

    @Test
    fun `score 100 unlocks game`() {
        var state = RunnerState(score = 99.9f, obstacles = listOf(RunnerObstacle(600f)))
        state = RunnerGame.tick(state, .05f)
        assertEquals(100, state.displayedScore)
        assertEquals(RunnerPhase.UNLOCKED, state.phase)
    }

    @Test
    fun `endless play passes 100 then keeps the best score after a hit`() {
        var state = RunnerState(score = 99.9f, obstacles = listOf(RunnerObstacle(600f)), endless = true)
        state = RunnerGame.tick(state, .05f)
        assertEquals(RunnerPhase.RUNNING, state.phase)
        state = RunnerGame.tick(state.copy(score = 120f, obstacles = listOf(RunnerObstacle(RunnerGame.HIT_LEFT))), .01f)
        assertEquals(RunnerPhase.HIT, state.phase)
        assertEquals(120, state.best)
        repeat(20) { if (state.phase == RunnerPhase.HIT) state = RunnerGame.tick(state, .05f) }
        assertEquals(RunnerPhase.RUNNING, state.phase)
        assertEquals(0, state.displayedScore)
        assertEquals(120, state.best)
        assertTrue(state.obstacles.isEmpty())
        assertFalse(state.copy(activeSeconds = 60f).canSkip)
    }

    @Test
    fun `final chase keeps the path clear until the catch`() {
        var state = RunnerState(score = RunnerGame.FINAL_CHASE_SCORE, obstacles = listOf(RunnerObstacle(-60f)))
        repeat(200) {
            if (state.phase != RunnerPhase.UNLOCKED) {
                state = RunnerGame.tick(state, .05f)
                assertTrue(state.phase != RunnerPhase.HIT)
            }
        }
        assertEquals(RunnerPhase.UNLOCKED, state.phase)
        assertTrue(state.obstacles.isEmpty())
    }

    @Test
    fun `level changes at 100, 300, 600, and 1000`() {
        val scores = listOf(0f, 99f, 100f, 299f, 300f, 599f, 600f, 999f, 1_000f, 50_000f)
        assertEquals(listOf(0, 0, 1, 1, 2, 2, 3, 3, 4, 4), scores.map(RunnerGame::levelAt))
    }

    @Test
    fun `game keeps getting faster and busier until the hardest point`() {
        for (score in 1..1_500) {
            assertTrue(RunnerGame.speedAt(score.toFloat()) > RunnerGame.speedAt(score - 1f))
            assertTrue(RunnerGame.gapAt(score.toFloat()) < RunnerGame.gapAt(score - 1f))
        }
        assertEquals(RunnerGame.speedAt(1_500f), RunnerGame.speedAt(9_999f), 0f)
    }

    @Test
    fun `each level adds one obstacle and keeps the old ones`() {
        val counts = listOf(0f, 100f, 300f, 600f, 1_000f).map { score ->
            val seen = (0 until 500).map { RunnerGame.pickObstacle(score, it / 500f) }.toSet()
            assertEquals(ObstacleKind.entries.take(seen.size).toSet(), seen)
            seen.size
        }
        assertEquals(listOf(3, 4, 5, 6, 7), counts)
    }

    @Test
    fun `every level can be beaten, with several obstacles on screen at the hardest`() {
        val jumpSeconds = 2f * RunnerGame.JUMP_VELOCITY / RunnerGame.GRAVITY
        for (start in listOf(0f, 100f, 300f, 600f, 1_000f, 1_500f)) {
            var mostAtOnce = 0
            for (seed in 1..40) {
                var state = RunnerState(score = start, endless = true, rng = seed * 7_919)
                repeat(60 * 40) {
                    // Jump so the top of the jump is over the middle of the obstacle. The window is a little
                    // wider than one frame, because the game speeds up between frames.
                    val speed = RunnerGame.speedAt(state.score)
                    val dinoMiddle = RunnerGame.HIT_LEFT + RunnerGame.HIT_WIDTH / 2f
                    val due = state.obstacles.any {
                        val middle = it.x + it.kind.width / 2f - speed * step
                        middle - dinoMiddle in (speed * jumpSeconds / 2f - 1.5f * speed * step)..(speed * jumpSeconds / 2f)
                    }
                    if (due) state = RunnerGame.jump(state)
                    state = RunnerGame.tick(state, step)
                    mostAtOnce = maxOf(mostAtOnce, state.obstacles.size)
                    assertEquals("start $start seed $seed score ${state.score}", RunnerPhase.RUNNING, state.phase)
                }
            }
            if (start >= 1_000f) assertTrue(mostAtOnce >= 2)
        }
    }

    @Test
    fun `three collisions offer skip and skip unlocks`() {
        var state = RunnerState()
        repeat(3) {
            state = state.copy(phase = RunnerPhase.RUNNING, obstacles = listOf(RunnerObstacle(RunnerGame.HIT_LEFT)), dinoHeight = 0f, verticalVelocity = 0f)
            state = RunnerGame.tick(state, .01f)
            assertEquals(RunnerPhase.HIT, state.phase)
        }
        assertEquals(3, state.deaths)
        assertTrue(state.canSkip)
        assertEquals(RunnerPhase.UNLOCKED, RunnerGame.skip(state).phase)
    }

    @Test
    fun `skip remains locked before accessibility threshold`() {
        val state = RunnerState(deaths = 2, activeSeconds = 59.9f)
        assertFalse(state.canSkip)
        assertEquals(state, RunnerGame.skip(state))
        assertTrue(state.copy(activeSeconds = 60f).canSkip)
    }
}
