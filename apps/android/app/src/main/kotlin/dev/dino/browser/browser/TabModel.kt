package dev.dino.browser.browser

const val DEFAULT_MAX_TABS = 20

data class BrowserTab(
    val id: Long,
    val url: String = DinoPages.NEW_TAB,
    val title: String = "New tab",
    val privateMode: Boolean = false,
    val lastAccessedAt: Long = 0L,
    val desktopMode: Boolean = false,
    val textZoom: Int = 100,
)

data class TabState(
    val tabs: List<BrowserTab>,
    val activeTabId: Long,
    val nextId: Long,
) {
    val activeTab: BrowserTab
        get() = tabs.first { it.id == activeTabId }

    fun add(
        url: String = DinoPages.NEW_TAB,
        privateMode: Boolean = false,
        now: Long = System.currentTimeMillis(),
        maxTabs: Int = DEFAULT_MAX_TABS,
    ): TabState {
        if (tabs.size >= maxTabs) return this
        val tab = BrowserTab(nextId, url = url, privateMode = privateMode, lastAccessedAt = now)
        return copy(tabs = tabs + tab, activeTabId = tab.id, nextId = nextId + 1)
    }

    fun select(id: Long, now: Long = System.currentTimeMillis()): TabState {
        if (tabs.none { it.id == id }) return this
        return copy(
            tabs = tabs.map { if (it.id == id) it.copy(lastAccessedAt = now) else it },
            activeTabId = id,
        )
    }

    fun close(id: Long, now: Long = System.currentTimeMillis()): TabState {
        if (tabs.size == 1 || tabs.none { it.id == id }) return this
        val oldIndex = tabs.indexOfFirst { it.id == id }
        val remaining = tabs.filterNot { it.id == id }
        val newActive = if (activeTabId == id) {
            remaining[minOf(oldIndex, remaining.lastIndex)].id
        } else activeTabId
        return copy(tabs = remaining, activeTabId = newActive).select(newActive, now)
    }

    /** Closes every private tab. If nothing else is left, one new normal tab remains. */
    fun closePrivate(now: Long = System.currentTimeMillis()): TabState {
        val remaining = tabs.filterNot { it.privateMode }
        if (remaining.size == tabs.size) return this
        if (remaining.isEmpty()) {
            val tab = BrowserTab(nextId, lastAccessedAt = now)
            return TabState(listOf(tab), tab.id, nextId + 1)
        }
        val active = remaining.firstOrNull { it.id == activeTabId } ?: remaining.maxBy { it.lastAccessedAt }
        return copy(tabs = remaining, activeTabId = active.id).select(active.id, now)
    }

    fun update(id: Long, transform: (BrowserTab) -> BrowserTab): TabState =
        copy(tabs = tabs.map { if (it.id == id) transform(it) else it })

    companion object {
        fun initial(privateMode: Boolean = false, now: Long = System.currentTimeMillis()): TabState =
            TabState(
                tabs = listOf(BrowserTab(1, privateMode = privateMode, lastAccessedAt = now)),
                activeTabId = 1,
                nextId = 2,
            )
    }
}
