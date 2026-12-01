package dev.dino.browser.game

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RunnerGameTest {
    @Test
    fun `jump only starts from ground while running`() {
        val jumped = RunnerGame.jump(RunnerState())
        assertTrue(jumped.verticalVelocity > 0f)
        val airborne = jumped.copy(dinoHeight = .1f)
        assertEquals(airborne, RunnerGame.jump(airborne))
        assertEquals(RunnerState(phase = RunnerPhase.HIT), RunnerGame.jump(RunnerState(phase = RunnerPhase.HIT)))
    }

    @Test
    fun `score 100 unlocks game`() {
        var state = RunnerState(score = 99.9f, obstacles = listOf(RunnerObstacle(.8f)))
        state = RunnerGame.tick(state, .05f)
        assertEquals(100, state.displayedScore)
        assertEquals(RunnerPhase.UNLOCKED, state.phase)
    }

    @Test
    fun `endless play passes 100 then keeps the best score after a hit`() {
        var state = RunnerState(score = 99.9f, obstacles = listOf(RunnerObstacle(.8f)), endless = true)
        state = RunnerGame.tick(state, .05f)
        assertEquals(RunnerPhase.RUNNING, state.phase)
        state = RunnerGame.tick(state.copy(score = 120f, obstacles = listOf(RunnerObstacle(.2f))), .01f)
        assertEquals(RunnerPhase.HIT, state.phase)
        assertEquals(120, state.best)
        repeat(20) { if (state.phase == RunnerPhase.HIT) state = RunnerGame.tick(state, .05f) }
        assertEquals(RunnerPhase.RUNNING, state.phase)
        assertEquals(0, state.displayedScore)
        assertEquals(120, state.best)
        assertFalse(state.copy(activeSeconds = 60f).canSkip)
    }

    @Test
    fun `final chase keeps the path clear until the catch`() {
        var state = RunnerState(score = RunnerGame.FINAL_CHASE_SCORE, obstacles = listOf(RunnerObstacle(-.11f)))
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
        for (start in listOf(0f, 100f, 300f, 600f, 1_000f, 1_500f)) {
            var mostAtOnce = 0
            for (seed in 1..40) {
                var state = RunnerState(score = start, endless = true, rng = seed * 7_919)
                repeat(60 * 40) {
                    // Jump so the middle of the jump is over the collision zone.
                    val takeOff = .205f + .4f * RunnerGame.speedAt(state.score)
                    if (state.obstacles.any { it.x in (takeOff - .03f)..takeOff }) state = RunnerGame.jump(state)
                    state = RunnerGame.tick(state, 1f / 60f)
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
            state = state.copy(phase = RunnerPhase.RUNNING, obstacles = listOf(RunnerObstacle(.2f)), dinoHeight = 0f, verticalVelocity = 0f)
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
