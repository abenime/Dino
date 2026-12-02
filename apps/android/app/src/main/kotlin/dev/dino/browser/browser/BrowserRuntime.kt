package dev.dino.browser.browser

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.os.Message
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SafeBrowsingResponse
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import dev.dino.browser.MainActivity
import java.io.ByteArrayInputStream
import java.util.LinkedHashMap
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class BrowserRuntime(
    private val activity: ComponentActivity,
    private val viewModel: BrowserViewModel,
    private val permissions: SitePermissionController,
    private val fileChooser: FileChooserController,
    private val downloads: DownloadController,
    private val trackerMatcherProvider: () -> TrackerMatcher,
    private val maxLiveWebViews: Int = 3,
) {
    private data class OwnerState(
        val ownerId: Long,
        val documentGeneration: AtomicLong = AtomicLong(0),
    )

    private data class Entry(
        val webView: WebView,
        val mobileUserAgent: String,
        val owner: OwnerState,
    )

    private val entries = LinkedHashMap<Long, Entry>(maxLiveWebViews + 1, 0.75f, true)
    private val owners = ConcurrentHashMap<Long, OwnerState>()
    private val ownerIds = AtomicLong(0)
    private val foreground = AtomicBoolean(false)
    private val assetLoader = WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(activity))
        .build()
    private val _generation = MutableStateFlow(0)
    val generation: StateFlow<Int> = _generation.asStateFlow()
    val downloadPrompt: StateFlow<DownloadPrompt?> = downloads.prompt

    private val topLevelHosts = ConcurrentHashMap<Long, String>()
    private val _protectionBypasses = MutableStateFlow<Set<String>>(emptySet())
    val protectionBypasses: StateFlow<Set<String>> = _protectionBypasses.asStateFlow()
    private var lastExternalLaunchAt = 0L
    private val rendererCrashWindows = mutableMapOf<Long, Pair<Long, Int>>()
    private val fullscreen = FullscreenController(activity)
    /** Addresses that failed to load, so Reload can try them again. */
    private val failedUrls = mutableMapOf<Long, String>()
    /** Popup tab, then the tab that opened it. */
    private val openers = mutableMapOf<Long, Long>()

    init {
        permissions.onMediaGranted = { tabId -> entries[tabId]?.webView?.keepScreenOn = true }
    }

    val liveWebViewCount: Int get() = entries.size

    fun prewarm() {
        obtain(viewModel.tabs.value.activeTab).onPause()
    }

    @SuppressLint("SetJavaScriptEnabled")
    fun obtain(tab: BrowserTab): WebView {
        val entry = entries[tab.id] ?: run {
            val created = createEntry(tab)
            val initialUrl = when (val decision = NavigationPolicy.evaluate(tab.url)) {
                is NavigationDecision.Allow -> decision.url
                is NavigationDecision.Block -> {
                    viewModel.message(decision.reason)
                    DinoPages.NEW_TAB
                }
            }
            created.owner.documentGeneration.incrementAndGet()
            created.webView.loadUrl(initialUrl)
            created
        }
        detach(entry.webView)
        applyTabPreferences(entry, tab)
        updateRunningTabs(tab.id)
        trim(tab.id)
        return entry.webView
    }

    private fun createEntry(tab: BrowserTab): Entry {
        val webView = WebView(activity)
        // Private tabs keep their cookies, storage, and cache apart from normal tabs.
        if (tab.privateMode && !viewModel.privateMode) PrivateProfile.attach(activity, webView)
        // With the default size, WebView tells pages the screen has almost no height, which breaks their layout.
        val fill = ViewGroup.LayoutParams.MATCH_PARENT
        webView.layoutParams = ViewGroup.LayoutParams(fill, fill)
        val owner = OwnerState(ownerIds.incrementAndGet())
        val created = Entry(webView, browserUserAgent(webView.settings.userAgentString.orEmpty()), owner)
        entries[tab.id] = created
        owners[tab.id] = owner
        configure(created, tab)
        return created
    }

    /** Runs the tab on screen, plus any tab on a call. */
    private fun updateRunningTabs(activeId: Long = viewModel.tabs.value.activeTabId) {
        entries.forEach { (id, entry) ->
            if ((foreground.get() && id == activeId) || permissions.usesMedia(id)) entry.webView.onResume() else entry.webView.onPause()
        }
    }

    /** Pausing a view in Compose must not interrupt a call in that tab. */
    fun onViewReleased(webView: WebView) {
        val tabId = entries.entries.firstOrNull { it.value.webView === webView }?.key
        if (tabId != null && !permissions.usesMedia(tabId)) webView.onPause()
    }

    /** Tabs that must stay loaded: calls, and pages waiting for an answer from their popup. */
    private fun mustKeep(tabId: Long): Boolean = permissions.usesMedia(tabId) || tabId in openers.values

    fun load(url: String) {
        when (val decision = NavigationPolicy.evaluate(url)) {
            is NavigationDecision.Allow -> withActive { entry ->
                beginNavigation(entry)
                entry.webView.loadUrl(decision.url)
            }
            is NavigationDecision.Block -> viewModel.message(decision.reason)
        }
    }

    fun goBack() = withActive { entry ->
        val history = entry.webView.copyBackForwardList()
        val current = history.currentIndex
        val failed = failedUrls[viewModel.tabs.value.activeTabId]
        if (DinoPages.classify(entry.webView.url.orEmpty()) == DinoPage.OFFLINE && failed != null) {
            // Skip the page that failed, or Back would only bring the error page up again.
            val target = (current - 1 downTo 0).firstOrNull { index ->
                val url = history.getItemAtIndex(index).url
                DinoPages.classify(url) != DinoPage.OFFLINE && !sameDocumentUrl(url, failed)
            }
            beginNavigation(entry)
            if (target == null) entry.webView.loadUrl(DinoPages.NEW_TAB) else entry.webView.goBackOrForward(target - current)
        } else if (entry.webView.canGoBack()) {
            beginNavigation(entry)
            entry.webView.goBack()
        }
    }

    fun goForward() = withActive { entry ->
        if (entry.webView.canGoForward()) {
            beginNavigation(entry)
            entry.webView.goForward()
        }
    }

    fun reload() = withActive { entry ->
        val failed = failedUrls[viewModel.tabs.value.activeTabId]
        beginNavigation(entry)
        if (failed != null && DinoPages.classify(entry.webView.url.orEmpty()) == DinoPage.OFFLINE) entry.webView.loadUrl(failed)
        else entry.webView.reload()
    }
    fun stop() = withActive { entry -> beginNavigation(entry); entry.webView.stopLoading() }
    fun find(query: String) = withActive { it.webView.findAllAsync(query.take(512)) }
    fun findNext(forward: Boolean) = withActive { it.webView.findNext(forward) }
    fun clearFind() { entries[viewModel.tabs.value.activeTabId]?.webView?.clearMatches() }
    fun respondToDownload(operationId: Long, allow: Boolean) = downloads.respond(operationId, allow)

    fun addTab(url: String, privateTab: Boolean = viewModel.privateMode): Long {
        clearFind()
        invalidatePendingOperations()
        return viewModel.addTab(url, privateTab)
    }

    /** Closes every private tab and destroys its page. Returns false if there were none. */
    fun closeAllPrivateTabs(): Boolean {
        if (viewModel.isPrivateTab(viewModel.tabs.value.activeTabId)) {
            clearFind()
            invalidatePendingOperations()
            fullscreen.exit()
        }
        val closed = viewModel.closePrivateTabs()
        closed.forEach { id ->
            openers.remove(id)
            removeEntry(id)
        }
        openers.values.removeAll { it in closed }
        updateRunningTabs()
        return closed.isNotEmpty()
    }

    fun selectTab(tabId: Long) {
        if (viewModel.tabs.value.activeTabId == tabId) return
        clearFind()
        invalidatePendingOperations()
        fullscreen.exit()
        viewModel.selectTab(tabId)
        updateRunningTabs()
    }

    fun closeTab(tabId: Long): Boolean {
        val wasActive = viewModel.tabs.value.activeTabId == tabId
        if (wasActive) {
            clearFind()
            invalidatePendingOperations()
        }
        val opener = openers.remove(tabId)
        val closed = viewModel.closeTab(tabId)
        if (closed) {
            removeEntry(tabId)
            // Closing a sign-in popup returns to the page that opened it.
            if (wasActive && opener != null) viewModel.selectTab(opener)
            openers.values.removeAll { it == tabId }
        }
        updateRunningTabs()
        return closed
    }

    fun toggleProtectionForCurrentSite() {
        val host = canonicalHost(viewModel.page.value.url.toUri().host)
        if (host == null || DinoPages.isLocal(viewModel.page.value.url)) {
            viewModel.message("Protection cannot be changed for this page")
            return
        }
        val old = _protectionBypasses.value
        val disabled = host !in old
        _protectionBypasses.value = if (disabled) old + host else old - host
        viewModel.message(if (disabled) "Protection disabled for $host this session" else "Protection enabled for $host")
        reload()
    }

    fun isProtectionDisabledFor(url: String, exceptions: Set<String> = _protectionBypasses.value): Boolean =
        canonicalHost(url.toUri().host)?.let(exceptions::contains) == true

    fun applyTabPreferences(tab: BrowserTab) {
        entries[tab.id]?.let { applyTabPreferences(it, tab) }
    }

    fun destroyTab(tabId: Long) = removeEntry(tabId)

    fun onPause() {
        foreground.set(false)
        permissions.onHostPaused()
        fileChooser.onHostPaused()
        downloads.onHostPaused()
        updateRunningTabs()
    }

    fun onResume() {
        foreground.set(true)
        updateRunningTabs()
    }

    fun onTrimMemory(level: Int) {
        if (level < android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) return
        val activeId = viewModel.tabs.value.activeTabId
        entries.keys.filter { it != activeId && !mustKeep(it) }.toList().forEach(::removeEntry)
    }

    fun clearBrowsingData(
        clearCookies: Boolean = true,
        clearCache: Boolean = true,
        clearStorage: Boolean = true,
        clearNavigationHistory: Boolean = true,
    ) {
        invalidatePendingOperations()
        entries.values.forEach {
            it.webView.stopLoading()
            if (clearCache) it.webView.clearCache(true)
            if (clearNavigationHistory) it.webView.clearHistory()
            if (clearStorage) it.webView.clearFormData()
        }
        if (clearCookies) {
            CookieManager.getInstance().removeAllCookies(null)
            CookieManager.getInstance().flush()
        }
        if (clearStorage) WebStorage.getInstance().deleteAllData()
    }

    fun destroyAll(clearPrivateData: Boolean = false) {
        foreground.set(false)
        fullscreen.exit()
        if (clearPrivateData) clearBrowsingData()
        invalidatePendingOperations()
        failedUrls.clear()
        openers.clear()
        val webViews = entries.values.map { it.webView }
        entries.clear()
        owners.clear()
        topLevelHosts.clear()
        rendererCrashWindows.clear()
        webViews.forEach(::destroy)
        fileChooser.destroy()
        permissions.destroy()
        downloads.destroy()
    }

    fun openCurrentExternally() {
        val uri = viewModel.page.value.url.toUri()
        openExternal(uri, allowWebSchemes = true, requireGesture = false, hasGesture = true)
    }

    private fun withActive(action: (Entry) -> Unit) {
        val tab = viewModel.tabs.value.activeTab
        action(entries[tab.id] ?: obtain(tab).let { entries.getValue(tab.id) })
    }

    private fun beginNavigation(entry: Entry) {
        entry.owner.documentGeneration.incrementAndGet()
        entry.webView.clearMatches()
        invalidatePendingOperations()
    }

    private fun invalidatePendingOperations() {
        permissions.invalidate()
        fileChooser.invalidate()
        downloads.invalidate()
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Suppress("DEPRECATION")
    private fun configure(entry: Entry, tab: BrowserTab) {
        val webView = entry.webView
        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            loadsImagesAutomatically = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            allowFileAccess = false
            allowContentAccess = false
            allowFileAccessFromFileURLs = false
            allowUniversalAccessFromFileURLs = false
            javaScriptCanOpenWindowsAutomatically = false
            // Needed for sign-in popups. They open as tabs, and only after a tap.
            setSupportMultipleWindows(true)
            mediaPlaybackRequiresUserGesture = true
            setGeolocationEnabled(true)
            setSupportZoom(true)
            builtInZoomControls = true
            displayZoomControls = false
            cacheMode = WebSettings.LOAD_DEFAULT
            safeBrowsingEnabled = true
        }
        webView.isLongClickable = true
        keepTypingVisible(webView)
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false)
        webView.webViewClient = DinoWebViewClient(tab.id, entry.owner.ownerId)
        webView.webChromeClient = DinoWebChromeClient(tab.id, entry.owner.ownerId)
        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            val owner = requestOwner(tab.id, entry.owner.ownerId, canonicalOrigin(webView.url.orEmpty()))
            if (owner == null || !isRequestCurrent(owner)) {
                viewModel.message("Background or stale download request blocked")
            } else {
                downloads.enqueue(
                    owner = owner,
                    spec = DownloadSpec(url, userAgent, contentDisposition, mimeType),
                    isCurrent = { isRequestCurrent(owner) },
                )
            }
        }
        applyTabPreferences(entry, tab)
    }

    /** Scrolls the text box being used into view after the keyboard makes the page shorter. */
    private fun keepTypingVisible(webView: WebView) {
        val scroll = Runnable {
            val keyboardOpen = ViewCompat.getRootWindowInsets(webView)?.isVisible(WindowInsetsCompat.Type.ime()) == true
            if (keyboardOpen) webView.evaluateJavascript(SCROLL_TO_TYPING, null)
        }
        webView.addOnLayoutChangeListener { _, _, top, _, bottom, _, oldTop, _, oldBottom ->
            if (bottom - top < oldBottom - oldTop) {
                // The keyboard slides in over many steps, so wait for the last one.
                webView.removeCallbacks(scroll)
                webView.postDelayed(scroll, KEYBOARD_SETTLE_MS)
            }
        }
    }

    private fun applyTabPreferences(entry: Entry, tab: BrowserTab) {
        entry.webView.settings.textZoom = tab.textZoom.coerceIn(50, 200)
        entry.webView.settings.userAgentString = if (tab.desktopMode) {
            entry.mobileUserAgent
                .replace(Regex("\\([^)]*Android[^)]*\\)"), "(X11; Linux x86_64)")
                .replace(" Mobile ", " ")
        } else entry.mobileUserAgent
    }

    private fun trim(keepTabId: Long) {
        while (entries.size > maxLiveWebViews) {
            val victimId = entries.keys.firstOrNull { it != keepTabId && !mustKeep(it) } ?: break
            removeEntry(victimId)
        }
    }

    private fun removeEntry(tabId: Long, expectedOwnerId: Long? = null) {
        val entry = entries[tabId] ?: return
        if (expectedOwnerId != null && entry.owner.ownerId != expectedOwnerId) return
        entries.remove(tabId)
        owners.remove(tabId, entry.owner)
        topLevelHosts.remove(tabId)
        rendererCrashWindows.remove(tabId)
        failedUrls.remove(tabId)
        permissions.onPageChanged(tabId)
        destroy(entry.webView)
    }

    private fun detach(webView: WebView) {
        (webView.parent as? ViewGroup)?.removeView(webView)
    }

    private fun destroy(webView: WebView) {
        detach(webView)
        webView.stopLoading()
        webView.webChromeClient = null
        webView.webViewClient = object : WebViewClient() {
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean = true
        }
        webView.removeAllViews()
        webView.destroy()
    }

    private fun rendererGone(tabId: Long, ownerId: Long, webView: WebView) {
        if (!isOwnerCurrent(tabId, ownerId, webView)) return
        val now = SystemClock.elapsedRealtime()
        val previous = rendererCrashWindows[tabId]
        removeEntry(tabId, ownerId)
        val count = if (previous != null && now - previous.first <= 30_000L) previous.second + 1 else 1
        rendererCrashWindows[tabId] = now to count
        when (count) {
            1 -> {
                _generation.value += 1
                viewModel.onSecurityWarning(tabId, "The page renderer stopped. Reloading once safely.")
            }
            2 -> {
                viewModel.onPageStarted(tabId, DinoPages.OFFLINE, 0L)
                _generation.value += 1
                viewModel.onSecurityWarning(tabId, "The renderer stopped again. A local recovery page was opened.")
            }
            else -> viewModel.onSecurityWarning(
                tabId,
                "The renderer repeatedly stopped. Automatic recovery paused; close or replace this tab.",
            )
        }
    }

    private fun isOwnerCurrent(tabId: Long, ownerId: Long, webView: WebView? = null): Boolean {
        val owner = owners[tabId] ?: return false
        if (owner.ownerId != ownerId) return false
        return webView == null || entries[tabId]?.webView === webView
    }

    private fun requestOwner(
        tabId: Long,
        ownerId: Long,
        origin: String?,
        requireForeground: Boolean = true,
    ): RequestOwnerToken? {
        if (requireForeground && !foreground.get()) return null
        val owner = owners[tabId]?.takeIf { it.ownerId == ownerId } ?: return null
        return RequestOwnerToken(tabId, ownerId, owner.documentGeneration.get(), origin)
    }

    private fun isRequestCurrent(owner: RequestOwnerToken): Boolean {
        if (viewModel.tabs.value.activeTabId != owner.tabId) return false
        val current = owners[owner.tabId] ?: return false
        if (current.ownerId != owner.webViewOwnerId || current.documentGeneration.get() != owner.documentGeneration) return false
        val currentOrigin = canonicalOrigin(entries[owner.tabId]?.webView?.url.orEmpty())
        return currentOrigin == owner.origin
    }

    private fun openExternal(
        uri: Uri,
        allowWebSchemes: Boolean,
        requireGesture: Boolean,
        hasGesture: Boolean,
    ): Boolean {
        val scheme = uri.scheme?.lowercase() ?: return false
        if (canonicalHost(uri.host) == DinoPages.ASSET_HOST) return false
        val now = SystemClock.elapsedRealtime()
        if (now - lastExternalLaunchAt < 800L) return false
        val allowed = if (allowWebSchemes) {
            scheme in setOf("http", "https", "mailto", "tel", "sms", "geo")
        } else {
            scheme in setOf("mailto", "tel", "sms", "geo")
        }
        if (!allowed || (requireGesture && !hasGesture)) return false
        return try {
            val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                addCategory(Intent.CATEGORY_BROWSABLE)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            if (scheme == "http" || scheme == "https") {
                // Dino opens web links too, so leave it out of its own list.
                val others = Intent.createChooser(intent, "Open with").apply {
                    putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(ComponentName(activity, MainActivity::class.java)))
                }
                activity.startActivity(others)
            } else {
                if (intent.resolveActivity(activity.packageManager) == null) return false
                activity.startActivity(intent)
            }
            lastExternalLaunchAt = now
            true
        } catch (_: ActivityNotFoundException) {
            false
        } catch (_: SecurityException) {
            false
        }
    }

    private inner class DinoWebViewClient(
        private val tabId: Long,
        private val ownerId: Long,
    ) : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            assetLoader.shouldInterceptRequest(request.url)?.let { return it }
            val owner = owners[tabId]?.takeIf { it.ownerId == ownerId } ?: return null
            if (!viewModel.settings.value.trackerBlocking) return null
            val decision = trackerMatcherProvider().classify(request.url.toString())
            if (decision !is TrackerDecision.Block) return null
            val exempt = topLevelHosts[tabId]?.let(_protectionBypasses.value::contains) == true
            if (exempt) return null
            viewModel.onBlocked(
                tabId,
                owner.documentGeneration.get(),
                "${decision.rule.domain}: ${decision.rule.rationale}",
            )
            return WebResourceResponse(
                "text/plain",
                "utf-8",
                204,
                "No Content",
                mapOf("Cache-Control" to "no-store"),
                ByteArrayInputStream(ByteArray(0)),
            )
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (!foreground.get() || viewModel.tabs.value.activeTabId != tabId || !isOwnerCurrent(tabId, ownerId, view)) return true
            val scheme = request.url.scheme?.lowercase()
            if (scheme == "http" || scheme == "https") {
                return when (val decision = NavigationPolicy.evaluate(request.url.toString())) {
                    is NavigationDecision.Allow -> {
                        entries[tabId]?.let(::beginNavigation)
                        if (decision.url != request.url.toString()) {
                            view.loadUrl(decision.url)
                            true
                        } else false
                    }
                    is NavigationDecision.Block -> {
                        viewModel.message(decision.reason)
                        true
                    }
                }
            }
            val opened = openExternal(
                request.url,
                allowWebSchemes = false,
                requireGesture = true,
                hasGesture = request.hasGesture(),
            )
            if (!opened) viewModel.message("External link blocked or unavailable")
            return true
        }

        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            if (!isOwnerCurrent(tabId, ownerId, view)) return
            val entry = entries[tabId] ?: return
            val documentGeneration = entry.owner.documentGeneration.incrementAndGet()
            permissions.onPageChanged(tabId)
            view.keepScreenOn = false
            if (DinoPages.classify(url) != DinoPage.OFFLINE) failedUrls.remove(tabId)
            if (viewModel.tabs.value.activeTabId == tabId) invalidatePendingOperations()
            canonicalHost(url.toUri().host)?.let { topLevelHosts[tabId] = it }
            viewModel.onPageStarted(tabId, url, documentGeneration)
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (!isOwnerCurrent(tabId, ownerId, view) || !sameDocumentUrl(view.url, url)) return
            rendererCrashWindows.remove(tabId)
            viewModel.onPageFinished(tabId, url, view.title, view.canGoBack(), view.canGoForward())
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!isOwnerCurrent(tabId, ownerId, view) || !request.isForMainFrame || !sameDocumentUrl(view.url, request.url.toString())) return
            if (!DinoPages.isLocal(request.url.toString())) {
                viewModel.message("Page unavailable. Tap the dino to play while you wait.")
                entries[tabId]?.let(::beginNavigation)
                failedUrls[tabId] = request.url.toString()
                view.loadUrl(DinoPages.OFFLINE)
            }
        }

        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            handler.cancel()
            if (!isOwnerCurrent(tabId, ownerId, view)) return
            // A bad certificate on an image or script must not replace the whole page.
            if (!sameDocumentUrl(view.url, error.url)) return
            viewModel.onSecurityWarning(tabId, "Unsafe certificate blocked")
            entries[tabId]?.let(::beginNavigation)
            failedUrls[tabId] = error.url
            view.loadUrl("${DinoPages.OFFLINE}#certificate-blocked")
        }

        override fun onSafeBrowsingHit(
            view: WebView,
            request: WebResourceRequest,
            threatType: Int,
            callback: SafeBrowsingResponse,
        ) {
            callback.backToSafety(true)
            if (isOwnerCurrent(tabId, ownerId, view)) {
                viewModel.onSecurityWarning(tabId, "Unsafe site blocked by Safe Browsing")
            }
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            rendererGone(tabId, ownerId, view)
            return true
        }
    }

    private inner class DinoWebChromeClient(
        private val tabId: Long,
        private val ownerId: Long,
    ) : WebChromeClient() {
        override fun onProgressChanged(view: WebView, newProgress: Int) {
            if (isOwnerCurrent(tabId, ownerId, view)) {
                viewModel.onProgress(tabId, newProgress, view.canGoBack(), view.canGoForward())
            }
        }

        override fun onReceivedTitle(view: WebView, title: String?) {
            if (isOwnerCurrent(tabId, ownerId, view)) viewModel.onTitle(tabId, title)
        }

        override fun onShowFileChooser(
            webView: WebView,
            filePathCallback: ValueCallback<Array<Uri>>,
            fileChooserParams: FileChooserParams,
        ): Boolean {
            val owner = requestOwner(tabId, ownerId, canonicalOrigin(webView.url.orEmpty()))
            if (owner == null) {
                // Returning false here would make WebView answer a second time.
                filePathCallback.onReceiveValue(null)
                return true
            }
            return fileChooser.open(owner, fileChooserParams, filePathCallback) { isRequestCurrent(owner) }
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            val origin = canonicalOrigin(request.origin.toString())
            val owner = requestOwner(tabId, ownerId, origin)
            if (owner == null) {
                request.deny()
                return
            }
            permissions.requestMedia(owner, request) { isRequestCurrent(owner) }
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) {
            permissions.cancelMedia(request)
        }

        override fun onGeolocationPermissionsShowPrompt(
            origin: String,
            callback: GeolocationPermissions.Callback,
        ) {
            val canonical = canonicalOrigin(origin)
            val owner = requestOwner(tabId, ownerId, canonical)
            if (owner == null) {
                callback.invoke(origin, false, false)
                return
            }
            permissions.requestLocation(owner, origin, callback) { isRequestCurrent(owner) }
        }

        override fun onGeolocationPermissionsHidePrompt() {
            val origin = canonicalOrigin(entries[tabId]?.webView?.url.orEmpty())
            requestOwner(tabId, ownerId, origin, requireForeground = false)?.let(permissions::cancelLocation)
        }

        override fun onCreateWindow(
            view: WebView,
            isDialog: Boolean,
            isUserGesture: Boolean,
            resultMsg: Message,
        ): Boolean {
            val transport = resultMsg.obj as? WebView.WebViewTransport ?: return false
            val allowed = isUserGesture && foreground.get() && viewModel.tabs.value.activeTabId == tabId && isOwnerCurrent(tabId, ownerId, view)
            if (!allowed) {
                viewModel.message("Popup blocked")
                return false
            }
            // A popup from a private tab is private too.
            val popupId = addTab(DinoPages.NEW_TAB, privateTab = viewModel.isPrivateTab(tabId))
            // At the tab limit no tab is added, so the current tab comes back.
            if (popupId == tabId) return false
            openers[popupId] = tabId
            // WebView loads the popup's address itself, which keeps its link to the page that opened it.
            transport.webView = createEntry(viewModel.tabs.value.activeTab).webView
            resultMsg.sendToTarget()
            return true
        }

        override fun onCloseWindow(window: WebView) {
            if (isOwnerCurrent(tabId, ownerId, window) && tabId in openers) closeTab(tabId)
        }

        override fun onShowCustomView(view: View, callback: CustomViewCallback) {
            if (viewModel.tabs.value.activeTabId == tabId) fullscreen.enter(view, callback) else callback.onCustomViewHidden()
        }

        override fun onHideCustomView() = fullscreen.exit()
    }

    private companion object {
        const val KEYBOARD_SETTLE_MS = 150L
        const val SCROLL_TO_TYPING = "(function(e){if(e&&(e.isContentEditable||/^(INPUT|TEXTAREA)$/.test(e.tagName))" +
            "&&e.scrollIntoViewIfNeeded)e.scrollIntoViewIfNeeded(true)})(document.activeElement)"
    }

    private fun sameDocumentUrl(first: String?, second: String?): Boolean {
        if (first == null || second == null) return false
        return canonicalizeHttpUrl(first) == canonicalizeHttpUrl(second)
    }
}
