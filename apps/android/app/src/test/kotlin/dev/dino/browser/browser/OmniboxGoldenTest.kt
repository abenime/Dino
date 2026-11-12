package dev.dino.browser.browser

import dev.dino.browser.testing.goldenResource
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class OmniboxGoldenTest {
    @Test
    fun `runs every shared omnibox routing vector`() {
        val root = Json.parseToJsonElement(goldenResource("shared/test-vectors/omnibox-routing.json")).jsonObject
        assertEquals(1, root.getValue("schemaVersion").jsonPrimitive.int)
        val template = root.getValue("fixtureSearchTemplate").jsonPrimitive.content
        val vectors = root.getValue("vectors").jsonArray
        assertEquals(16, vectors.size)
        val names = mutableSetOf<String>()
        vectors.forEach { element ->
            val vector = element.jsonObject
            val name = vector.getValue("name").jsonPrimitive.content
            assertTrue("Duplicate vector $name", names.add(name))
            val expected = vector.getValue("expected").jsonObject
            val actual = OmniboxParser.parse(vector.getValue("input").jsonPrimitive.content, template).asGoldenObject()
            assertEquals(name, expected, actual)
        }
        assertTrue(names.containsAll(setOf(
            "loopback with port uses HTTP",
            "IPv4 literal uses HTTP",
            "bracketed IPv6 loopback uses HTTP",
            "internationalized host becomes ASCII",
            "javascript scheme is rejected",
        )))
    }

    private fun OmniboxTarget.asGoldenObject(): JsonObject = when (this) {
        is OmniboxTarget.Navigate -> JsonObject(
            mapOf("action" to kotlinx.serialization.json.JsonPrimitive("navigate"), "uri" to kotlinx.serialization.json.JsonPrimitive(uri)),
        )
        is OmniboxTarget.Search -> JsonObject(
            mapOf(
                "action" to kotlinx.serialization.json.JsonPrimitive("search"),
                "query" to kotlinx.serialization.json.JsonPrimitive(query),
                "uri" to kotlinx.serialization.json.JsonPrimitive(uri),
            ),
        )
        is OmniboxTarget.Reject -> JsonObject(
            mapOf(
                "action" to kotlinx.serialization.json.JsonPrimitive("reject"),
                "reason" to kotlinx.serialization.json.JsonPrimitive(reason.code),
            ),
        )
    }
}
