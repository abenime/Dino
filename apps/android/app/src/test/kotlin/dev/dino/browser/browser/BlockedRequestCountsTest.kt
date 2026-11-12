package dev.dino.browser.browser

import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BlockedRequestCountsTest {
    @Test
    fun `parallel increments are exact and stale generations are rejected`() {
        val counts = BlockedRequestCounts()
        counts.start(tabId = 7, documentGeneration = 11)
        val workers = Executors.newFixedThreadPool(8)
        repeat(4_000) { workers.submit { counts.increment(7, 11, "tracker.example: test") } }
        workers.shutdown()
        workers.awaitTermination(5, TimeUnit.SECONDS)
        assertEquals(4_000, counts.count(7))

        counts.start(tabId = 7, documentGeneration = 12)
        assertNull(counts.increment(7, 11, "stale"))
        assertEquals(1, counts.increment(7, 12, "tracker.example: matched rule"))
        assertEquals(1, counts.count(7))
        assertEquals("tracker.example: matched rule", counts.lastReason(7))
    }
}
