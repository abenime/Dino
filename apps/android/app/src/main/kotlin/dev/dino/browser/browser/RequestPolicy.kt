package dev.dino.browser.browser

internal const val REQUEST_MAX_AGE_MS = 30_000L
internal const val REQUEST_RATE_LIMIT_MS = 800L

data class RequestOwnerToken(
    val tabId: Long,
    val webViewOwnerId: Long,
    val documentGeneration: Long,
    val origin: String?,
)

internal object RequestPolicy {
    fun isFresh(createdAt: Long, now: Long, stillCurrent: Boolean): Boolean =
        createdAt >= 0L && now >= createdAt && now - createdAt <= REQUEST_MAX_AGE_MS && stillCurrent

    fun isRateLimited(previousAt: Long?, now: Long): Boolean =
        previousAt != null && now >= previousAt && now - previousAt < REQUEST_RATE_LIMIT_MS

    fun sameDocument(first: RequestOwnerToken, second: RequestOwnerToken): Boolean =
        first.tabId == second.tabId &&
            first.webViewOwnerId == second.webViewOwnerId &&
            first.documentGeneration == second.documentGeneration &&
            first.origin == second.origin
}
