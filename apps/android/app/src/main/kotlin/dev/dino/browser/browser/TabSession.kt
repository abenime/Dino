package dev.dino.browser.browser

import android.content.Context

/** Open tabs as plain text: the active position, then one address per line. Private tabs never reach this. */
object TabSession {
    fun encode(state: TabState): String {
        val tabs = state.tabs.filterNot { it.privateMode }
        val active = tabs.indexOfFirst { it.id == state.activeTabId }.coerceAtLeast(0)
        val urls = tabs.map { if (DinoPages.isLocal(it.url)) DinoPages.NEW_TAB else it.url }
        return (listOf(active.toString()) + urls).joinToString("\n")
    }

    /** Checks every saved address again, and returns null when there is nothing safe to restore. */
    fun decode(text: String?): TabState? {
        val lines = text?.lines().orEmpty()
        val active = lines.firstOrNull()?.toIntOrNull() ?: return null
        val saved = lines.drop(1).take(DEFAULT_MAX_TABS).map { (NavigationPolicy.evaluate(it) as? NavigationDecision.Allow)?.url }
        val activeUrl = saved.getOrNull(active)
        val urls = saved.filterNotNull()
        if (urls.isEmpty()) return null
        val tabs = urls.mapIndexed { index, url ->
            BrowserTab(id = index + 1L, url = url, title = if (DinoPages.isLocal(url)) "New tab" else canonicalNetworkHost(url) ?: url)
        }
        // Skipped addresses before the active tab move it to an earlier position.
        val position = if (activeUrl == null) 0 else saved.take(active).count { it != null }
        return TabState(tabs = tabs, activeTabId = tabs[position].id, nextId = tabs.size + 1L)
    }
}

class TabSessionStore(context: Context) {
    private val preferences = context.getSharedPreferences("dino_tabs", Context.MODE_PRIVATE)

    fun load(): TabState? = TabSession.decode(preferences.getString(KEY, null))

    fun save(state: TabState) = preferences.edit().putString(KEY, TabSession.encode(state)).apply()

    private companion object {
        const val KEY = "open_tabs"
    }
}
