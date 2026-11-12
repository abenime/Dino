package dev.dino.browser.browser

import java.net.IDN
import java.util.Locale

sealed interface OmniboxTarget {
    data class Navigate(val uri: String) : OmniboxTarget
    data class Search(val query: String, val uri: String) : OmniboxTarget
    data class Reject(val reason: OmniboxRejectReason) : OmniboxTarget
}

enum class OmniboxRejectReason(val code: String, val userMessage: String) {
    BLOCKED_SCHEME("blocked-scheme", "This address scheme is blocked"),
    UNSUPPORTED_SCHEME("unsupported-scheme", "This address scheme is not supported"),
    CONTROL_CHARACTER("control-character", "Control characters are not allowed"),
    EMPTY("empty", "Enter an address or search"),
    INVALID_URL("invalid-url", "The address is invalid"),
    TOO_LONG("too-long", "Address or search is too long"),
    INVALID_SEARCH_TEMPLATE("invalid-search-template", "Search provider configuration is invalid");

    companion object {
        fun fromCode(code: String): OmniboxRejectReason? = entries.firstOrNull { it.code == code }
    }
}

object OmniboxParser {
    private val explicitScheme = Regex("^([A-Za-z][A-Za-z0-9+.-]*):")
    private val blockedSchemes = setOf("javascript", "data", "file")

    fun parse(raw: String, searchTemplate: String): OmniboxTarget {
        if (raw.length > MAX_OMNIBOX_LENGTH) return OmniboxTarget.Reject(OmniboxRejectReason.TOO_LONG)
        if (raw.any(Char::isISOControl)) return OmniboxTarget.Reject(OmniboxRejectReason.CONTROL_CHARACTER)
        val input = raw.trim()
        if (input.isEmpty()) return OmniboxTarget.Reject(OmniboxRejectReason.EMPTY)

        val schemeMatch = explicitScheme.find(input)
        val localPortCandidate = input.matches(Regex("(?i)^localhost:\\d{1,5}(?:[/?#].*)?$"))
        if (schemeMatch != null && !localPortCandidate) {
            val scheme = schemeMatch.groupValues[1].lowercase(Locale.US)
            if (scheme == "http" || scheme == "https") {
                val uri = canonicalizeHttpUrl(input) ?: return OmniboxTarget.Reject(OmniboxRejectReason.INVALID_URL)
                return OmniboxTarget.Navigate(uri)
            }
            return OmniboxTarget.Reject(
                if (scheme in blockedSchemes) OmniboxRejectReason.BLOCKED_SCHEME else OmniboxRejectReason.UNSUPPORTED_SCHEME,
            )
        }

        bareHostScheme(input)?.let { scheme ->
            val uri = canonicalizeHttpUrl("$scheme://$input")
                ?: return OmniboxTarget.Reject(OmniboxRejectReason.INVALID_URL)
            return OmniboxTarget.Navigate(uri)
        }
        return search(input, searchTemplate)
    }

    private fun bareHostScheme(input: String): String? {
        if (input.any(Char::isWhitespace)) return null
        val authority = input.substringBefore('/').substringBefore('?').substringBefore('#')
        val host = when {
            authority.startsWith('[') -> authority.substringAfter('[').substringBefore(']', missingDelimiterValue = "")
            authority.substringAfterLast(':', "").all(Char::isDigit) && ':' in authority -> authority.substringBeforeLast(':')
            else -> authority
        }
        if (host.isEmpty()) return null
        if (host.equals("localhost", ignoreCase = true)) return "http"
        if (isIpv4(host)) return "http"
        if (':' in host) return if (host.equals("::1", ignoreCase = true)) "http" else "https"
        if ('.' !in host) return null
        val ascii = runCatching { IDN.toASCII(host, IDN.USE_STD3_ASCII_RULES) }.getOrNull() ?: return null
        if (canonicalHost(ascii) == null) return null
        return "https"
    }

    private fun isIpv4(host: String): Boolean {
        val parts = host.split('.')
        return parts.size == 4 && parts.all { part ->
            part.isNotEmpty() && part.length <= 3 && part.all(Char::isDigit) && part.toIntOrNull() in 0..255
        }
    }

    private fun search(query: String, template: String): OmniboxTarget {
        if (template.windowed("{query}".length).count { it == "{query}" } != 1) {
            return OmniboxTarget.Reject(OmniboxRejectReason.INVALID_SEARCH_TEMPLATE)
        }
        val uri = template.replace("{query}", encodeQuery(query))
        if (uri.length > MAX_URL_LENGTH || NavigationPolicy.evaluate(uri) !is NavigationDecision.Allow) {
            return OmniboxTarget.Reject(OmniboxRejectReason.INVALID_SEARCH_TEMPLATE)
        }
        return OmniboxTarget.Search(query, uri)
    }

    private fun encodeQuery(value: String): String = buildString {
        value.encodeToByteArray().forEach { byte ->
            val unsigned = byte.toInt() and 0xff
            val unreserved = unsigned in 'a'.code..'z'.code || unsigned in 'A'.code..'Z'.code ||
                unsigned in '0'.code..'9'.code || unsigned == '-'.code || unsigned == '.'.code ||
                unsigned == '_'.code || unsigned == '~'.code
            if (unreserved) append(unsigned.toChar()) else append("%${unsigned.toString(16).uppercase(Locale.US).padStart(2, '0')}")
        }
    }
}

enum class DinoPage { NEW_TAB, OFFLINE }

object DinoPages {
    const val ASSET_HOST = "appassets.androidplatform.net"
    const val ASSET_ORIGIN = "https://$ASSET_HOST"
    const val NEW_TAB = "$ASSET_ORIGIN/assets/newtab.html"
    const val OFFLINE = "$ASSET_ORIGIN/assets/offline.html"

    fun classify(url: String): DinoPage? {
        val parsed = runCatching { java.net.URI(url) }.getOrNull() ?: return null
        if (!parsed.scheme.equals("https", ignoreCase = true) || parsed.rawUserInfo != null) return null
        val networkUrl = runCatching { parsed.toURL() }.getOrNull() ?: return null
        if (networkUrl.port != -1 || canonicalHost(networkUrl.host) != ASSET_HOST) return null
        return when (parsed.path) {
            "/assets/newtab.html" -> DinoPage.NEW_TAB
            "/assets/offline.html" -> DinoPage.OFFLINE
            else -> null
        }
    }

    fun isLocal(url: String): Boolean = classify(url) != null
}
