package dev.dino.browser.browser

import java.net.URI
import java.util.Locale

internal fun canonicalizeHttpUrl(rawUrl: String): String? {
    if (rawUrl.any { it.isISOControl() || it == '\\' }) return null
    val parsed = runCatching { URI(rawUrl) }.getOrNull() ?: return null
    val scheme = parsed.scheme?.lowercase(Locale.US) ?: return null
    if (scheme != "http" && scheme != "https") return null
    if (parsed.rawUserInfo != null || parsed.rawAuthority.isNullOrEmpty()) return null
    val url = runCatching { parsed.toURL() }.getOrNull() ?: return null
    val host = canonicalHost(url.host.removePrefix("[").removeSuffix("]")) ?: return null
    val port = url.port
    if (port !in -1..65_535) return null
    val defaultPort = if (scheme == "https") 443 else 80
    val renderedHost = if (':' in host) "[$host]" else host
    val renderedPort = if (port == -1 || port == defaultPort) "" else ":$port"
    val path = parsed.rawPath.orEmpty().ifEmpty { "/" }
    if (!path.startsWith('/')) return null
    val query = parsed.rawQuery?.let { "?$it" }.orEmpty()
    val fragment = parsed.rawFragment?.let { "#$it" }.orEmpty()
    return "$scheme://$renderedHost$renderedPort$path$query$fragment"
}
