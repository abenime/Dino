package dev.dino.browser.browser

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NavigationPolicyTest {
    @Test
    fun `allows and canonicalizes ordinary web and controlled local pages`() {
        assertEquals(NavigationDecision.Allow("https://example.com/a"), NavigationPolicy.evaluate("https://Example.COM/a"))
        assertTrue(NavigationPolicy.evaluate(DinoPages.NEW_TAB) is NavigationDecision.Allow)
        assertEquals(NavigationDecision.Allow("http://localhost:8080/"), NavigationPolicy.evaluate("http://LOCALHOST:8080"))
    }

    @Test
    fun `identifies as a normal browser`() {
        assertEquals(
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
            browserUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36"),
        )
    }

    @Test
    fun `denies active content local files credentials and malformed input`() {
        listOf(
            "javascript:alert(1)",
            "data:text/html,bad",
            "file:///etc/passwd",
            "https://user:pass@example.com/",
            "not a URL",
            "https://appassets.androidplatform.net/assets/unknown.html",
        ).forEach { assertTrue("Expected block for $it", NavigationPolicy.evaluate(it) is NavigationDecision.Block) }
    }

    @Test
    fun `local page classification compares canonical host and exact path`() {
        assertTrue(DinoPages.isLocal("https://APPASSETS.ANDROIDPLATFORM.NET/assets/newtab.html"))
        assertTrue(DinoPages.isLocal("https://appassets.androidplatform.net/assets/offline.html#certificate-blocked"))
        val lookalike = "https://appassets.androidplatform.net.evil.example/assets/newtab.html"
        assertFalse(DinoPages.isLocal(lookalike))
        assertTrue(NavigationPolicy.evaluate(lookalike) is NavigationDecision.Allow)
        assertFalse(DinoPages.isLocal("https://appassets.androidplatform.net:443/assets/newtab.html"))
        assertFalse(DinoPages.isLocal("http://appassets.androidplatform.net/assets/newtab.html"))
        assertFalse(DinoPages.isLocal("https://appassets.androidplatform.net/assets/newtab.html.evil"))
    }

    @Test
    fun `denies bounded and control character violations`() {
        assertTrue(NavigationPolicy.evaluate("https://example.com/" + "a".repeat(MAX_URL_LENGTH)) is NavigationDecision.Block)
        assertTrue(NavigationPolicy.evaluate("https://example.com/\nheader") is NavigationDecision.Block)
        assertTrue(
            OmniboxParser.parse("x".repeat(MAX_OMNIBOX_LENGTH + 1), "https://example.com/?q={query}") is OmniboxTarget.Reject,
        )
    }
}
