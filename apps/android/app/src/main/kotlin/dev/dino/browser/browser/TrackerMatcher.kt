package dev.dino.browser.browser

import dev.dino.browser.contracts.TrackerCategory
import dev.dino.browser.contracts.TrackerPolicy
import dev.dino.browser.contracts.TrackerRule
import java.net.IDN
import java.net.Inet6Address
import java.net.InetAddress
import java.net.URI
import java.util.Locale

sealed interface TrackerDecision {
    val normalizedHost: String?
    val matchedDomain: String?

    data class Allow(override val normalizedHost: String) : TrackerDecision {
        override val matchedDomain: String? = null
    }

    data class Block(
        override val normalizedHost: String,
        val rule: TrackerRule,
    ) : TrackerDecision {
        override val matchedDomain: String = rule.domain
    }

    data object Invalid : TrackerDecision {
        override val normalizedHost: String? = null
        override val matchedDomain: String? = null
    }
}

/** Immutable reversed-label matcher. Matching performs no disk or network I/O. */
class TrackerMatcher private constructor(private val root: Node) {
    private data class Node(val rule: TrackerRule?, val children: Map<String, Node>)

    fun classify(rawUrl: String): TrackerDecision {
        val host = canonicalNetworkHost(rawUrl) ?: return TrackerDecision.Invalid
        return matchCanonicalHost(host)?.let { TrackerDecision.Block(host, it) } ?: TrackerDecision.Allow(host)
    }

    fun matchesHost(rawHost: String?): Boolean = canonicalHost(rawHost)?.let(::matchCanonicalHost) != null

    private fun matchCanonicalHost(host: String): TrackerRule? {
        val labels = host.split('.').asReversed()
        var node = root
        for ((index, label) in labels.withIndex()) {
            node = node.children[label] ?: return null
            val rule = node.rule
            if (rule != null && (rule.includeSubdomains || index == labels.lastIndex)) return rule
        }
        return node.rule
    }

    companion object {
        fun fromPolicy(policy: TrackerPolicy): TrackerMatcher = fromRules(policy.entries)

        fun fromDomains(domains: Collection<String>): TrackerMatcher = fromRules(
            domains.asSequence().mapNotNull { domain ->
                canonicalHost(domain)?.takeIf { '.' in it }?.let {
                    TrackerRule(it, TrackerCategory.ADVERTISING, includeSubdomains = true, rationale = "Test rule")
                }
            }.take(256).toList(),
        )

        private fun fromRules(rules: Collection<TrackerRule>): TrackerMatcher {
            val mutableRoot = MutableNode()
            rules.take(256).forEach { rule ->
                val domain = canonicalHost(rule.domain) ?: return@forEach
                var cursor = mutableRoot
                domain.split('.').asReversed().forEach { label ->
                    cursor = cursor.children.getOrPut(label) { MutableNode() }
                }
                cursor.rule = rule.copy(domain = domain)
            }
            return TrackerMatcher(mutableRoot.freeze())
        }
    }

    private class MutableNode {
        var rule: TrackerRule? = null
        val children = mutableMapOf<String, MutableNode>()
        fun freeze(): Node = Node(rule, children.mapValues { it.value.freeze() }.toMap())
    }
}

internal fun canonicalNetworkHost(rawUrl: String): String? {
    val strict = runCatching { URI(rawUrl) }.getOrNull() ?: return null
    val scheme = strict.scheme?.lowercase(Locale.US) ?: return null
    if (scheme != "http" && scheme != "https") return null
    val host = runCatching { strict.toURL().host }.getOrNull()?.removePrefix("[")?.removeSuffix("]")
    return canonicalHost(host)
}

internal fun canonicalHost(rawHost: String?): String? {
    var host = rawHost ?: return null
    if (host.isEmpty() || host.any { it.isWhitespace() || it.isISOControl() }) return null
    if (host.endsWith('.')) host = host.dropLast(1)
    if (host.isEmpty() || host.length > 253) return null

    if (':' in host) {
        if (!host.matches(Regex("^[0-9A-Fa-f:]+$"))) return null
        val parsed = runCatching { InetAddress.getByName(host) }.getOrNull()
        return if (parsed is Inet6Address) host.lowercase(Locale.US) else null
    }

    val ascii = runCatching { IDN.toASCII(host, IDN.USE_STD3_ASCII_RULES).lowercase(Locale.US) }.getOrNull() ?: return null
    if (ascii.isEmpty() || ascii.length > 253) return null
    val labels = ascii.split('.')
    if (labels.any { label ->
            label.isEmpty() || label.length > 63 || label.first() == '-' || label.last() == '-' ||
                label.any { !it.isLetterOrDigit() && it != '-' }
        }
    ) return null
    if (labels.size == 4 && labels.all { it.all(Char::isDigit) } && labels.any { it.toIntOrNull() !in 0..255 }) return null
    return ascii
}
