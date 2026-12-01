package dev.dino.browser

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import org.w3c.dom.NodeList

/** Builds and lint accept these mistakes, but phones refuse to install the app or calls stop working. */
class ManifestTest {
    private val manifest = DocumentBuilderFactory.newInstance().newDocumentBuilder()
        .parse(File("src/main/AndroidManifest.xml")).documentElement

    private fun NodeList.elements(): List<Element> = (0 until length).map { item(it) as Element }
    private fun Element.all(tag: String): List<Element> = getElementsByTagName(tag).elements()
    private fun Element.name(): String = getAttribute("android:name")

    @Test
    fun `each app query has at most one action, data, and link type`() {
        val intents = manifest.all("queries").flatMap { it.all("intent") }
        assertTrue(intents.isNotEmpty())
        for (intent in intents) {
            assertEquals(1, intent.all("action").size)
            assertTrue(intent.all("data").size <= 1)
        }
        val schemes = intents.flatMap { it.all("data") }.map { it.getAttribute("android:scheme") }.filter { it.isNotEmpty() }
        assertEquals(setOf("https", "http", "mailto", "tel", "sms", "geo"), schemes.toSet())
    }

    @Test
    fun `calls have every permission they need`() {
        val permissions = manifest.all("uses-permission").map { it.name() }
        for (name in listOf("INTERNET", "CAMERA", "RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS")) {
            assertTrue(name, "android.permission.$name" in permissions)
        }
    }

    @Test
    fun `web links can open Dino, and turning the phone does not restart it`() {
        val main = manifest.all("activity").single { it.name() == ".MainActivity" }
        val links = main.all("intent-filter").single { filter -> filter.all("action").any { it.name() == "android.intent.action.VIEW" } }
        assertEquals(setOf("http", "https"), links.all("data").map { it.getAttribute("android:scheme") }.toSet())
        assertTrue(links.all("category").map { it.name() }.containsAll(listOf("android.intent.category.DEFAULT", "android.intent.category.BROWSABLE")))
        for (activity in manifest.all("activity")) {
            val changes = activity.getAttribute("android:configChanges").split('|')
            assertTrue(activity.name(), changes.containsAll(listOf("orientation", "screenSize", "keyboardHidden", "uiMode")))
        }
    }

    @Test
    fun `no hardware is required to install`() {
        for (feature in manifest.all("uses-feature")) assertEquals(feature.name(), "false", feature.getAttribute("android:required"))
    }
}
