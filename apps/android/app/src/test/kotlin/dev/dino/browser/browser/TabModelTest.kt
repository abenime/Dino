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

    @Test
    fun `closing private tabs keeps normal tabs and picks the last one used`() {
        var state = TabState.initial(now = 1)
            .add("https://two.example", now = 2)
            .add("https://secret.example", privateMode = true, now = 3)
            .add("https://hidden.example", privateMode = true, now = 4)
        state = state.select(2, now = 5).select(4, now = 6)
        state = state.closePrivate(now = 7)
        assertEquals(listOf(1L, 2L), state.tabs.map { it.id })
        assertEquals(2L, state.activeTabId)
    }

    @Test
    fun `closing private tabs when only private tabs are open leaves one new tab`() {
        var state = TabState.initial(privateMode = true, now = 1).add(privateMode = true, now = 2)
        state = state.closePrivate(now = 3)
        assertEquals(1, state.tabs.size)
        assertFalse(state.activeTab.privateMode)
        assertEquals(DinoPages.NEW_TAB, state.activeTab.url)
        assertTrue(state.activeTab.id > 2L)
    }

    @Test
    fun `closing private tabs does nothing when there are none`() {
        val state = TabState.initial(now = 1).add(now = 2)
        assertEquals(state, state.closePrivate(now = 3))
    }

    @Test
    fun `private tabs are never saved for the next launch`() {
        val state = TabState.initial(now = 1)
            .add("https://saved.example", now = 2)
            .add("https://secret.example", privateMode = true, now = 3)
        val saved = TabSession.encode(state)
        assertFalse(saved.contains("secret"))
        assertTrue(saved.contains("saved.example"))
    }
}
