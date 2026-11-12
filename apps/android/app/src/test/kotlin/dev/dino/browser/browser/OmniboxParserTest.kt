package dev.dino.browser.browser

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class OmniboxParserTest {
    private val search = "https://search.example/?q={query}"

    @Test
    fun `blank and explicit unsafe schemes are rejected`() {
        assertEquals(
            OmniboxTarget.Reject(OmniboxRejectReason.EMPTY),
            OmniboxParser.parse("   ", search),
        )
        assertEquals(
            OmniboxTarget.Reject(OmniboxRejectReason.BLOCKED_SCHEME),
            OmniboxParser.parse("JaVaScRiPt:alert(1)", search),
        )
    }

    @Test
    fun `host and explicit URLs are canonicalized`() {
        assertEquals(
            OmniboxTarget.Navigate("https://example.com/docs?q=1"),
            OmniboxParser.parse("Example.COM/docs?q=1", search),
        )
        assertEquals(
            OmniboxTarget.Navigate("http://localhost:8080/health"),
            OmniboxParser.parse("http://localhost:8080/health", search),
        )
    }

    @Test
    fun `words become encoded searches`() {
        assertEquals(
            OmniboxTarget.Search("dino browser", "https://search.example/?q=dino%20browser"),
            OmniboxParser.parse("dino browser", search),
        )
    }

    @Test
    fun `invalid search template fails closed`() {
        assertTrue(OmniboxParser.parse("two words", "https://example.test/?q=%s") is OmniboxTarget.Reject)
    }
}
