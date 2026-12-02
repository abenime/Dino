package dev.dino.browser.browser

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import dev.dino.browser.contracts.ThemeId
import dev.dino.browser.data.AppSettings
import dev.dino.browser.data.BookmarkEntity
import dev.dino.browser.data.BrowsingRepository
import dev.dino.browser.data.HistoryEntity
import dev.dino.browser.data.SearchEngine
import dev.dino.browser.data.SettingsRepository
import dev.dino.browser.generated.GeneratedSharedContractFallbacks
import dev.dino.browser.onboarding.AwakeningEvent
import dev.dino.browser.onboarding.AwakeningResult
import dev.dino.browser.onboarding.AwakeningState
import dev.dino.browser.onboarding.AwakeningStateMachine
import dev.dino.browser.onboarding.AwakeningVisual
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class PageState(
    val url: String = DinoPages.NEW_TAB,
    val title: String = "New tab",
    val progress: Int = 0,
    val loading: Boolean = false,
    val canGoBack: Boolean = false,
    val canGoForward: Boolean = false,
    val blockedRequests: Int = 0,
    val lastBlockedReason: String? = null,
    val securityMessage: String? = null,
)

internal class BlockedRequestCounts {
    private data class Counter(
        val documentGeneration: Long,
        val count: AtomicInteger = AtomicInteger(),
        val lastReason: AtomicReference<String?> = AtomicReference(null),
    )
    private val counters = ConcurrentHashMap<Long, Counter>()

    fun start(tabId: Long, documentGeneration: Long) {
        counters[tabId] = Counter(documentGeneration)
    }

    fun increment(tabId: Long, documentGeneration: Long, reason: String): Int? {
        var result: Int? = null
        counters.computeIfPresent(tabId) { _, counter ->
            if (counter.documentGeneration == documentGeneration) {
                counter.lastReason.set(reason.take(320))
                result = counter.count.incrementAndGet()
            }
            counter
        }
        return result
    }

    fun isCurrent(tabId: Long, documentGeneration: Long): Boolean =
        counters[tabId]?.documentGeneration == documentGeneration

    fun count(tabId: Long): Int = counters[tabId]?.count?.get() ?: 0
    fun lastReason(tabId: Long): String? = counters[tabId]?.lastReason?.get()
    fun remove(tabId: Long) { counters.remove(tabId) }
}

class BrowserViewModel(
    private val browsingRepository: BrowsingRepository?,
    private val settingsRepository: SettingsRepository?,
    val privateMode: Boolean,
) : ViewModel() {
    private val _tabs = MutableStateFlow(TabState.initial(privateMode))
    val tabs: StateFlow<TabState> = _tabs.asStateFlow()

    private val _page = MutableStateFlow(PageState())
    val page: StateFlow<PageState> = _page.asStateFlow()
    private val blockedRequestCounts = BlockedRequestCounts().apply { start(1L, 0L) }

    private val _messages = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val messages = _messages.asSharedFlow()

    val settings: StateFlow<AppSettings> = settingsRepository?.settings?.stateIn(
        viewModelScope,
        SharingStarted.Eagerly,
        AppSettings(),
    ) ?: MutableStateFlow(
        AppSettings(
            loaded = true,
            onboardingComplete = true,
            trackerBlocking = true,
            theme = ThemeId(GeneratedSharedContractFallbacks.DEFAULT_THEME_ID),
        ),
    )

    val history: StateFlow<List<HistoryEntity>> = (browsingRepository?.history ?: flowOf(emptyList()))
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
    val bookmarks: StateFlow<List<BookmarkEntity>> = (browsingRepository?.bookmarks ?: flowOf(emptyList()))
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private var sessionRestored = false

    /** Runs once, before any page loads. Later calls, such as after the screen is rebuilt, do nothing. */
    fun restoreSession(saved: TabState?) {
        if (sessionRestored || privateMode) return
        sessionRestored = true
        if (saved == null) return
        _tabs.value = saved
        saved.tabs.forEach { blockedRequestCounts.start(it.id, 0L) }
        _page.value = PageState(url = saved.activeTab.url, title = saved.activeTab.title)
    }

    fun addTab(url: String = DinoPages.NEW_TAB, privateTab: Boolean = privateMode): Long {
        val destination = when (val decision = NavigationPolicy.evaluate(url)) {
            is NavigationDecision.Allow -> decision.url
            is NavigationDecision.Block -> {
                message(decision.reason)
                DinoPages.NEW_TAB
            }
        }
        val previous = _tabs.value
        val updated = previous.add(url = destination, privateMode = privateMode || privateTab)
        _tabs.value = updated
        if (updated === previous || updated.activeTabId == previous.activeTabId) {
            message("Tab limit reached")
        } else {
            blockedRequestCounts.start(updated.activeTabId, 0L)
            _page.value = PageState(url = destination)
        }
        return updated.activeTabId
    }

    fun selectTab(id: Long) {
        _tabs.value = _tabs.value.select(id)
        val tab = _tabs.value.activeTab
        _page.value = PageState(
            url = tab.url,
            title = tab.title,
            blockedRequests = blockedRequestCounts.count(tab.id),
            lastBlockedReason = blockedRequestCounts.lastReason(tab.id),
        )
    }

    fun closeTab(id: Long): Boolean {
        val before = _tabs.value
        _tabs.value = before.close(id)
        val closed = before.tabs.size != _tabs.value.tabs.size
        if (closed) {
            blockedRequestCounts.remove(id)
            val active = _tabs.value.activeTab
            _page.value = PageState(
                url = active.url,
                title = active.title,
                blockedRequests = blockedRequestCounts.count(active.id),
                lastBlockedReason = blockedRequestCounts.lastReason(active.id),
            )
        }
        return closed
    }

    /** Closes every private tab, and returns the ones that were closed. */
    fun closePrivateTabs(): List<Long> {
        val before = _tabs.value
        val closed = before.tabs.filter { it.privateMode }.map { it.id }
        if (closed.isEmpty()) return closed
        _tabs.value = before.closePrivate()
        closed.forEach(blockedRequestCounts::remove)
        val active = _tabs.value.activeTab
        blockedRequestCounts.start(active.id, 0L)
        _page.value = PageState(
            url = active.url,
            title = active.title,
            blockedRequests = blockedRequestCounts.count(active.id),
            lastBlockedReason = blockedRequestCounts.lastReason(active.id),
        )
        return closed
    }

    fun isPrivateTab(tabId: Long): Boolean =
        privateMode || _tabs.value.tabs.firstOrNull { it.id == tabId }?.privateMode == true

    fun onPageStarted(tabId: Long, url: String, documentGeneration: Long = 0L) {
        val boundedUrl = url.take(MAX_URL_LENGTH)
        blockedRequestCounts.start(tabId, documentGeneration)
        _tabs.value = _tabs.value.update(tabId) { it.copy(url = boundedUrl) }
        if (_tabs.value.activeTabId == tabId) {
            _page.value = _page.value.copy(
                url = boundedUrl,
                loading = true,
                progress = 0,
                securityMessage = null,
                blockedRequests = 0,
                lastBlockedReason = null,
            )
        }
    }

    fun onProgress(tabId: Long, progress: Int, canBack: Boolean, canForward: Boolean) {
        if (_tabs.value.activeTabId == tabId) {
            _page.update {
                it.copy(
                    progress = progress.coerceIn(0, 100),
                    loading = progress < 100,
                    canGoBack = canBack,
                    canGoForward = canForward,
                )
            }
        }
    }

    fun onTitle(tabId: Long, title: String?) {
        val safeTitle = title?.take(MAX_TITLE_LENGTH).orEmpty()
            .ifBlank { _tabs.value.tabs.firstOrNull { it.id == tabId }?.url ?: "Tab" }
        _tabs.value = _tabs.value.update(tabId) { it.copy(title = safeTitle) }
        if (_tabs.value.activeTabId == tabId) _page.update { it.copy(title = safeTitle) }
    }

    fun onPageFinished(tabId: Long, url: String, title: String?, canBack: Boolean, canForward: Boolean) {
        val boundedUrl = url.take(MAX_URL_LENGTH)
        onTitle(tabId, title)
        _tabs.value = _tabs.value.update(tabId) { it.copy(url = boundedUrl) }
        if (_tabs.value.activeTabId == tabId) {
            _page.update {
                it.copy(
                    url = boundedUrl,
                    progress = 100,
                    loading = false,
                    canGoBack = canBack,
                    canGoForward = canForward,
                    blockedRequests = blockedRequestCounts.count(tabId),
                    lastBlockedReason = blockedRequestCounts.lastReason(tabId),
                )
            }
        }
        if (!isPrivateTab(tabId) && !DinoPages.isLocal(boundedUrl)) {
            viewModelScope.launch { browsingRepository?.recordVisit(boundedUrl, title.orEmpty()) }
        }
    }

    fun onBlocked(tabId: Long, documentGeneration: Long, reason: String) {
        if (blockedRequestCounts.increment(tabId, documentGeneration, reason) == null) return
        _page.update { current ->
            if (_tabs.value.activeTabId == tabId && blockedRequestCounts.isCurrent(tabId, documentGeneration)) {
                current.copy(
                    blockedRequests = blockedRequestCounts.count(tabId),
                    lastBlockedReason = blockedRequestCounts.lastReason(tabId),
                )
            } else current
        }
    }

    fun onSecurityWarning(tabId: Long, message: String) {
        if (_tabs.value.activeTabId == tabId) {
            _page.update { it.copy(securityMessage = message, loading = false) }
        }
        message(message)
    }

    fun updateNavigationState(tabId: Long, canBack: Boolean, canForward: Boolean) {
        if (_tabs.value.activeTabId == tabId) {
            _page.update { it.copy(canGoBack = canBack, canGoForward = canForward) }
        }
    }

    fun toggleDesktopMode(): BrowserTab {
        val id = _tabs.value.activeTabId
        _tabs.value = _tabs.value.update(id) { it.copy(desktopMode = !it.desktopMode) }
        return _tabs.value.activeTab
    }

    fun setTextZoom(zoom: Int): BrowserTab {
        val id = _tabs.value.activeTabId
        _tabs.value = _tabs.value.update(id) { it.copy(textZoom = zoom.coerceIn(50, 200)) }
        return _tabs.value.activeTab
    }

    fun addBookmark(url: String = _page.value.url, title: String = _page.value.title) {
        if (isPrivateTab(_tabs.value.activeTabId)) {
            message("Bookmarks are unavailable in private browsing")
            return
        }
        viewModelScope.launch {
            browsingRepository?.addBookmark(url, title)
            message("Bookmark saved")
        }
    }

    fun removeBookmark(url: String) {
        viewModelScope.launch { browsingRepository?.removeBookmark(url) }
    }

    fun clearPersistentData(clearHistory: Boolean, clearBookmarks: Boolean, onComplete: () -> Unit = {}) {
        viewModelScope.launch {
            browsingRepository?.clearSelected(clearHistory, clearBookmarks)
            onComplete()
            message("Browsing data cleared")
        }
    }

    fun setTheme(themeId: ThemeId) = settingsRepository.launchUpdate { setTheme(themeId) }
    fun setReduceMotion(enabled: Boolean) = settingsRepository.launchUpdate { setReduceMotion(enabled) }
    fun setMuted(enabled: Boolean) = settingsRepository.launchUpdate { setMuted(enabled) }
    fun setTrackerBlocking(enabled: Boolean) = settingsRepository.launchUpdate { setTrackerBlocking(enabled) }
    fun setSearchEngine(engine: SearchEngine) = settingsRepository.launchUpdate { setSearchEngine(engine) }
    fun setHomepage(homepage: String) = settingsRepository.launchUpdate { setHomepage(homepage) }

    fun message(text: String) { _messages.tryEmit(text) }

    private fun SettingsRepository?.launchUpdate(block: suspend SettingsRepository.() -> Unit) {
        val repository = this ?: return
        viewModelScope.launch { repository.block() }
    }

    class Factory(
        private val browsingRepository: BrowsingRepository?,
        private val settingsRepository: SettingsRepository?,
        private val privateMode: Boolean,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T =
            BrowserViewModel(browsingRepository, settingsRepository, privateMode) as T
    }
}

enum class OnboardingPersistenceStatus { IDLE, SAVING, FAILED }

data class OnboardingUiState(
    val initialized: Boolean = false,
    val state: AwakeningState = AwakeningState.GAME,
    val visual: AwakeningVisual? = null,
    val pendingPersistence: Boolean = false,
    val browserPresented: Boolean = false,
    val persistenceStatus: OnboardingPersistenceStatus = OnboardingPersistenceStatus.IDLE,
)

class MainCoordinatorViewModel internal constructor(
    settingsFlow: Flow<AppSettings>,
    private val persistOnboardingCompletion: suspend () -> Unit,
) : ViewModel() {
    constructor(settingsRepository: SettingsRepository) : this(
        settingsFlow = settingsRepository.settings,
        persistOnboardingCompletion = { settingsRepository.setOnboardingComplete(true) },
    )

    val settings: StateFlow<AppSettings> = settingsFlow.stateIn(
        viewModelScope,
        SharingStarted.Eagerly,
        AppSettings(),
    )
    private val _onboarding = MutableStateFlow(OnboardingUiState())
    val onboarding: StateFlow<OnboardingUiState> = _onboarding.asStateFlow()
    private var durableCompletion = false
    private var persistenceJob: Job? = null

    fun initialize(onboardingComplete: Boolean) {
        if (_onboarding.value.initialized) return
        durableCompletion = onboardingComplete
        val result = AwakeningStateMachine.reduce(AwakeningState.GAME, AwakeningEvent.Launch(onboardingComplete))
        _onboarding.value = OnboardingUiState(initialized = true, state = result.state)
    }

    fun thresholdReached(reducedMotion: Boolean) {
        apply(AwakeningEvent.ScoreChanged(AwakeningStateMachine.SCORE_THRESHOLD, reducedMotion))
    }

    fun transitionCompleted() {
        val result = apply(AwakeningEvent.TransitionCompleted)
        if (result.persistOnboardingComplete && !durableCompletion) {
            _onboarding.update { it.copy(pendingPersistence = true, browserPresented = false) }
        }
    }

    fun transitionFailed() { apply(AwakeningEvent.TransitionFailed) }
    fun suspended() { apply(AwakeningEvent.Suspended) }

    fun replayOnboarding() {
        val result = apply(AwakeningEvent.ReplayRequested)
        if (result.retainExistingCompletion) {
            _onboarding.update {
                it.copy(pendingPersistence = false, browserPresented = false, persistenceStatus = OnboardingPersistenceStatus.IDLE)
            }
        }
    }

    fun browserPresented() {
        if (_onboarding.value.state != AwakeningState.BROWSER) return
        _onboarding.update { it.copy(browserPresented = true) }
        persistCompletionIfReady()
    }

    fun retryPendingCompletion() = persistCompletionIfReady()

    private fun apply(event: AwakeningEvent): AwakeningResult {
        val result = AwakeningStateMachine.reduce(_onboarding.value.state, event)
        _onboarding.update { current -> current.copy(state = result.state, visual = result.visual) }
        return result
    }

    private fun persistCompletionIfReady() {
        val state = _onboarding.value
        if (!state.pendingPersistence || !state.browserPresented || durableCompletion || persistenceJob?.isActive == true) return
        persistenceJob = viewModelScope.launch {
            _onboarding.update { it.copy(persistenceStatus = OnboardingPersistenceStatus.SAVING) }
            val saved = runCatching { persistOnboardingCompletion() }.isSuccess
            if (saved) {
                durableCompletion = true
                _onboarding.update {
                    it.copy(pendingPersistence = false, persistenceStatus = OnboardingPersistenceStatus.IDLE)
                }
            } else {
                _onboarding.update { it.copy(persistenceStatus = OnboardingPersistenceStatus.FAILED) }
            }
        }
    }

    class Factory(private val repository: SettingsRepository) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = MainCoordinatorViewModel(repository) as T
    }
}
