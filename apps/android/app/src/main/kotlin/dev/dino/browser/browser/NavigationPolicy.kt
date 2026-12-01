package dev.dino.browser.browser

import java.net.URI

const val MAX_URL_LENGTH = 8_192
const val MAX_OMNIBOX_LENGTH = 2_048
const val MAX_TITLE_LENGTH = 200

sealed interface NavigationDecision {
    data class Allow(val url: String) : NavigationDecision
    data class Block(val reason: String) : NavigationDecision
}

/** Removes the WebView marker, which makes some sites refuse sign-in and calls. */
fun browserUserAgent(value: String): String = value.replace("; wv", "").replace(Regex(" Version/[0-9.]+"), "")

/** Pure navigation policy used before any URL reaches WebView. */
object NavigationPolicy {
    fun evaluate(rawUrl: String): NavigationDecision {
        if (rawUrl.isBlank()) return NavigationDecision.Block("Empty address blocked")
        if (rawUrl.length > MAX_URL_LENGTH) return NavigationDecision.Block("Address is too long")
        if (rawUrl.any(Char::isISOControl)) return NavigationDecision.Block("Address contains control characters")

        val parsed = runCatching { URI(rawUrl) }.getOrNull()
            ?: return NavigationDecision.Block("Malformed address blocked")
        if (parsed.rawUserInfo != null) return NavigationDecision.Block("Addresses containing credentials are blocked")
        val canonical = canonicalizeHttpUrl(rawUrl)
            ?: return NavigationDecision.Block("Unsupported or malformed address")
        if (canonical.length > MAX_URL_LENGTH) return NavigationDecision.Block("Address is too long")

        val host = canonicalNetworkHost(canonical)
            ?: return NavigationDecision.Block("Address host is invalid")
        if (host == DinoPages.ASSET_HOST && !DinoPages.isLocal(rawUrl)) {
            return NavigationDecision.Block("Unknown local page blocked")
        }
        return NavigationDecision.Allow(canonical)
    }
}
