package dev.dino.browser.browser

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class TabSessionTest {
    @Test
    fun `tabs and the active one survive a restart`() {
        val state = TabState.initial(now = 1)
            .add("https://one.example/", now = 2)
            .add("https://two.example/", now = 3)
            .select(2, now = 4)
        val restored = TabSession.decode(TabSession.encode(state))!!
        assertEquals(listOf(DinoPages.NEW_TAB, "https://one.example/", "https://two.example/"), restored.tabs.map { it.url })
        assertEquals("https://one.example/", restored.activeTab.url)
        assertEquals(4L, restored.add(now = 5).activeTabId)
    }

    @Test
    fun `private tabs are never saved`() {
        val state = TabState.initial(now = 1).add("https://secret.example/", privateMode = true, now = 2)
        assertFalse(TabSession.encode(state).contains("secret"))
    }

    @Test
    fun `unsafe or damaged sessions are ignored`() {
        assertNull(TabSession.decode(null))
        assertNull(TabSession.decode(""))
        assertNull(TabSession.decode("broken\nhttps://a.example/"))
        assertNull(TabSession.decode("0\njavascript:alert(1)\nfile:///etc/passwd"))
        val restored = TabSession.decode("2\nfile:///bad\nhttps://a.example/\nhttps://b.example/")!!
        assertEquals("https://b.example/", restored.activeTab.url)
        assertEquals("https://a.example/", TabSession.decode("99\nhttps://a.example/")!!.activeTab.url)
    }

    @Test
    fun `offline page becomes a new tab after a restart`() {
        val state = TabState.initial(now = 1).update(1) { it.copy(url = DinoPages.OFFLINE) }
        assertEquals(DinoPages.NEW_TAB, TabSession.decode(TabSession.encode(state))!!.activeTab.url)
    }
}
