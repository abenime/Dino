package dev.dino.browser.browser

import dev.dino.browser.contracts.TrackerCategory
import dev.dino.browser.contracts.TrackerPolicy
import dev.dino.browser.contracts.TrackerRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TrackerMatcherTest {
    @Test
    fun `matches exact domains and subdomains only`() {
        val matcher = TrackerMatcher.fromDomains(setOf("tracker.example", "metrics.test"))
        assertTrue(matcher.matchesHost("tracker.example"))
        assertTrue(matcher.matchesHost("a.b.tracker.example"))
        assertTrue(matcher.matchesHost("METRICS.TEST."))
        assertFalse(matcher.matchesHost("nottracker.example"))
        assertFalse(matcher.matchesHost("tracker.example.evil.test"))
        assertFalse(matcher.matchesHost(null))
    }

    @Test
    fun `matcher does not retain mutable input`() {
        val domains = mutableSetOf("one.example")
        val matcher = TrackerMatcher.fromDomains(domains)
        domains.clear()
        domains += "two.example"
        assertTrue(matcher.matchesHost("cdn.one.example"))
        assertFalse(matcher.matchesHost("two.example"))
    }

    @Test
    fun `policy honors exact-only rules and canonical IDN hosts`() {
        val policy = TrackerPolicy(
            schemaVersion = 1,
            title = "test",
            reviewedOn = "2026-11-12",
            entries = listOf(
                TrackerRule(
                    domain = "xn--bcher-kva.example",
                    category = TrackerCategory.ANALYTICS,
                    includeSubdomains = false,
                    rationale = "Test only",
                ),
            ),
        )
        val matcher = TrackerMatcher.fromPolicy(policy)
        val exact = matcher.classify("https://bücher.example/pixel")
        assertTrue(exact is TrackerDecision.Block)
        assertEquals("xn--bcher-kva.example", exact.normalizedHost)
        assertTrue(matcher.classify("https://sub.bücher.example/pixel") is TrackerDecision.Allow)
        assertEquals(TrackerDecision.Invalid, matcher.classify("file:///tmp/xn--bcher-kva.example"))
    }

    @Test
    fun `multiple terminal dots are malformed`() {
        assertFalse(TrackerMatcher.fromDomains(setOf("tracker.example")).matchesHost("tracker.example.."))
    }
}
