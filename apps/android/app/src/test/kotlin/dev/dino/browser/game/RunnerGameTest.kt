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
        var state = RunnerState(score = 99.9f, obstacleX = .8f)
        state = RunnerGame.tick(state, .05f)
        assertEquals(100, state.displayedScore)
        assertEquals(RunnerPhase.UNLOCKED, state.phase)
    }

    @Test
    fun `endless play passes 100 then keeps the best score after a hit`() {
        var state = RunnerState(score = 99.9f, obstacleX = .8f, endless = true)
        state = RunnerGame.tick(state, .05f)
        assertEquals(RunnerPhase.RUNNING, state.phase)
        state = RunnerGame.tick(state.copy(score = 120f, obstacleX = .2f), .01f)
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
        var state = RunnerState(score = RunnerGame.FINAL_CHASE_SCORE, obstacleX = -.11f)
        repeat(200) {
            if (state.phase != RunnerPhase.UNLOCKED) {
                state = RunnerGame.tick(state, .05f)
                assertTrue(state.phase != RunnerPhase.HIT)
                assertTrue(state.obstacleX < 0f || state.obstacleX > 1f)
            }
        }
        assertEquals(RunnerPhase.UNLOCKED, state.phase)
    }

    @Test
    fun `three collisions offer skip and skip unlocks`() {
        var state = RunnerState()
        repeat(3) {
            state = state.copy(phase = RunnerPhase.RUNNING, obstacleX = .2f, dinoHeight = 0f, verticalVelocity = 0f)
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
