package dev.dino.browser.browser

import dev.dino.browser.contracts.SharedContractFallbacks
import dev.dino.browser.testing.goldenResource
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

class TrackerMatchingGoldenTest {
    @Test
    fun `runs every shared tracker matching vector`() {
        val matcher = TrackerMatcher.fromPolicy(SharedContractFallbacks.trackerPolicy)
        val root = Json.parseToJsonElement(goldenResource("shared/test-vectors/tracker-matching.json")).jsonObject
        assertEquals(1, root.getValue("schemaVersion").jsonPrimitive.int)
        val vectors = root.getValue("vectors").jsonArray
        assertEquals(10, vectors.size)
        vectors.forEach { element ->
            val vector = element.jsonObject
            val name = vector.getValue("name").jsonPrimitive.content
            val expected = vector.getValue("expected").jsonObject
            assertEquals(name, expected, matcher.classify(vector.getValue("url").jsonPrimitive.content).asGoldenObject())
        }
    }

    private fun TrackerDecision.asGoldenObject(): JsonObject = JsonObject(
        mapOf(
            "decision" to JsonPrimitive(
                when (this) {
                    is TrackerDecision.Allow -> "allow"
                    is TrackerDecision.Block -> "block"
                    TrackerDecision.Invalid -> "invalid"
                },
            ),
            "normalizedHost" to (normalizedHost?.let(::JsonPrimitive) ?: JsonNull),
            "matchedDomain" to (matchedDomain?.let(::JsonPrimitive) ?: JsonNull),
        ),
    )
}
