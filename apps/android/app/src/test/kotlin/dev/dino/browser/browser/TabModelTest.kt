package dev.dino.browser.browser

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TabModelTest {
    @Test
    fun `adding selects the new tab and respects bound`() {
        var state = TabState.initial(now = 1)
        state = state.add("https://one.example", now = 2, maxTabs = 2)
        assertEquals(2, state.tabs.size)
        assertEquals("https://one.example", state.activeTab.url)
        val bounded = state.add("https://three.example", now = 3, maxTabs = 2)
        assertEquals(state, bounded)
    }

    @Test
    fun `closing active tab selects adjacent tab`() {
        var state = TabState.initial(now = 1)
            .add("https://two.example", now = 2)
            .add("https://three.example", now = 3)
        val closing = state.activeTabId
        state = state.close(closing, now = 4)
        assertEquals(2, state.tabs.size)
        assertFalse(state.tabs.any { it.id == closing })
        assertEquals("https://two.example", state.activeTab.url)
    }

    @Test
    fun `last tab cannot be closed`() {
        val state = TabState.initial(now = 1)
        assertEquals(state, state.close(state.activeTabId, now = 2))
    }

    @Test
    fun `tab page preferences stay isolated`() {
        var state = TabState.initial(now = 1).add(now = 2)
        val second = state.activeTabId
        state = state.update(second) { it.copy(desktopMode = true, textZoom = 150) }
        assertTrue(state.activeTab.desktopMode)
        assertEquals(150, state.activeTab.textZoom)
        assertFalse(state.tabs.first().desktopMode)
        assertEquals(100, state.tabs.first().textZoom)
    }
}
