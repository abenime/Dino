package dev.dino.browser.browser

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RequestPolicyTest {
    @Test
    fun `freshness requires active owner and bounded age`() {
        assertTrue(RequestPolicy.isFresh(createdAt = 1_000, now = 2_000, stillCurrent = true))
        assertFalse(RequestPolicy.isFresh(createdAt = 1_000, now = 2_000, stillCurrent = false))
        assertFalse(RequestPolicy.isFresh(createdAt = 1_000, now = 31_001, stillCurrent = true))
        assertFalse(RequestPolicy.isFresh(createdAt = 2_000, now = 1_000, stillCurrent = true))
    }

    @Test
    fun `document tokens include tab owner generation and origin`() {
        val first = RequestOwnerToken(1, 4, 7, "https://example.test:443")
        assertTrue(RequestPolicy.sameDocument(first, first.copy()))
        assertFalse(RequestPolicy.sameDocument(first, first.copy(tabId = 2)))
        assertFalse(RequestPolicy.sameDocument(first, first.copy(webViewOwnerId = 5)))
        assertFalse(RequestPolicy.sameDocument(first, first.copy(documentGeneration = 8)))
        assertFalse(RequestPolicy.sameDocument(first, first.copy(origin = "https://other.test:443")))
    }

    @Test
    fun `repeated request inside window is rate limited`() {
        assertFalse(RequestPolicy.isRateLimited(null, 1_000))
        assertTrue(RequestPolicy.isRateLimited(1_000, 1_500))
        assertFalse(RequestPolicy.isRateLimited(1_000, 1_800))
    }
}
