package dev.dino.browser.onboarding

import dev.dino.browser.testing.goldenResource
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

class AwakeningStateMachineGoldenTest {
    @Test
    fun `runs every shared awakening state vector`() {
        val root = Json.parseToJsonElement(goldenResource("shared/test-vectors/awakening-state-machine.json")).jsonObject
        assertEquals(1, root.getValue("schemaVersion").jsonPrimitive.int)
        val vectors = root.getValue("vectors").jsonArray
        assertEquals(10, vectors.size)
        vectors.forEach { element ->
            val vector = element.jsonObject
            val from = requireNotNull(AwakeningState.fromWire(vector.getValue("from").jsonPrimitive.content))
            val eventObject = vector.getValue("event").jsonObject
            val event = when (eventObject.getValue("type").jsonPrimitive.content) {
                "score-changed" -> AwakeningEvent.ScoreChanged(
                    score = eventObject.getValue("score").jsonPrimitive.int,
                    reducedMotion = eventObject["reducedMotion"]?.jsonPrimitive?.booleanOrNull ?: false,
                )
                "launch" -> AwakeningEvent.Launch(eventObject.getValue("onboardingComplete").jsonPrimitive.boolean)
                "transition-completed" -> AwakeningEvent.TransitionCompleted
                "transition-failed" -> AwakeningEvent.TransitionFailed
                "replay-requested" -> AwakeningEvent.ReplayRequested
                "suspended" -> AwakeningEvent.Suspended
                else -> error("Unknown vector event")
            }
            val expected = vector.getValue("expected").jsonObject
            val actual = AwakeningStateMachine.reduce(from, event)
            assertEquals(vector.getValue("name").jsonPrimitive.content, expected.getValue("state").jsonPrimitive.content, actual.state.wireValue)
            assertEquals(expected.getValue("persistOnboardingComplete").jsonPrimitive.boolean, actual.persistOnboardingComplete)
            assertEquals(expected["visual"]?.jsonPrimitive?.content, actual.visual?.wireValue)
            assertEquals(expected["retainExistingCompletion"]?.jsonPrimitive?.booleanOrNull ?: false, actual.retainExistingCompletion)
        }
    }

    @Test
    fun `threshold and browser persistence events are idempotent`() {
        val first = AwakeningStateMachine.reduce(AwakeningState.GAME, AwakeningEvent.ScoreChanged(100))
        val duplicate = AwakeningStateMachine.reduce(first.state, AwakeningEvent.ScoreChanged(105))
        assertEquals(AwakeningState.TRANSFORMATION, duplicate.state)
        assertEquals(false, duplicate.persistOnboardingComplete)
        val completed = AwakeningStateMachine.reduce(duplicate.state, AwakeningEvent.TransitionCompleted)
        assertEquals(true, completed.persistOnboardingComplete)
        assertEquals(false, AwakeningStateMachine.reduce(completed.state, AwakeningEvent.TransitionCompleted).persistOnboardingComplete)
    }
}
