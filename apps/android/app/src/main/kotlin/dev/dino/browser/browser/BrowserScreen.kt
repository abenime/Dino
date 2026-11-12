package dev.dino.browser.browser

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Computer
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.StarBorder
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.Tab
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.filled.ZoomIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.dino.browser.contracts.ThemeCatalog
import dev.dino.browser.contracts.ThemeId
import dev.dino.browser.data.SearchEngine
import dev.dino.browser.ui.dino.DinoGlyph
import kotlinx.coroutines.flow.collectLatest

enum class BrowserPanel { TABS, BOOKMARKS, HISTORY, SETTINGS }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BrowserScreen(
    viewModel: BrowserViewModel,
    runtime: BrowserRuntime,
    permissions: SitePermissionController,
    themeCatalog: ThemeCatalog,
    onBrowserPresented: () -> Unit,
    onOpenPrivate: () -> Unit,
    onReplayOnboarding: () -> Unit,
    onShare: (String, String) -> Unit,
    onCopy: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val tabs by viewModel.tabs.collectAsStateWithLifecycle()
    val page by viewModel.page.collectAsStateWithLifecycle()
    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val history by viewModel.history.collectAsStateWithLifecycle()
    val bookmarks by viewModel.bookmarks.collectAsStateWithLifecycle()
    val generation by runtime.generation.collectAsStateWithLifecycle()
    val protectionBypasses by runtime.protectionBypasses.collectAsStateWithLifecycle()
    val downloadPrompt by runtime.downloadPrompt.collectAsStateWithLifecycle()
    val permissionPrompt by permissions.prompt.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val omniboxState = if (viewModel.privateMode) remember { mutableStateOf("") } else rememberSaveable { mutableStateOf("") }
    var omnibox by omniboxState
    var omniboxFocused by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var panel by remember { mutableStateOf<BrowserPanel?>(null) }
    var findOpen by remember { mutableStateOf(false) }
    val findTextState = if (viewModel.privateMode) remember { mutableStateOf("") } else rememberSaveable { mutableStateOf("") }
    var findText by findTextState
    var browserLaidOut by remember { mutableStateOf(false) }
    var zoomOpen by remember { mutableStateOf(false) }
    var clearConfirmation by remember { mutableStateOf(false) }
    var clearHistory by rememberSaveable { mutableStateOf(true) }
    var clearBookmarks by rememberSaveable { mutableStateOf(true) }
    var clearCookies by rememberSaveable { mutableStateOf(true) }
    var clearCacheAndStorage by rememberSaveable { mutableStateOf(true) }

    LaunchedEffect(page.url, omniboxFocused) {
        if (!omniboxFocused) omnibox = if (DinoPages.isLocal(page.url)) "" else page.url
    }
    LaunchedEffect(tabs.activeTabId, page.url) {
        findOpen = false
        findText = ""
        runtime.clearFind()
    }
    LaunchedEffect(browserLaidOut) {
        if (browserLaidOut) {
            androidx.compose.runtime.withFrameNanos { }
            onBrowserPresented()
        }
    }
    LaunchedEffect(Unit) {
        viewModel.messages.collectLatest { snackbar.showSnackbar(it) }
    }

    fun submit(value: String) {
        val target = OmniboxParser.parse(value, settings.searchEngine.queryTemplate)
        val destination = when (target) {
            is OmniboxTarget.Search -> target.uri
            is OmniboxTarget.Navigate -> target.uri
            is OmniboxTarget.Reject -> {
                viewModel.message(target.reason.userMessage)
                return
            }
        }
        runtime.load(destination)
        focusManager.clearFocus()
        keyboard?.hide()
    }

    fun newTab() {
        val start = settings.homepage.takeIf { it.isNotBlank() }?.let {
            when (val parsed = OmniboxParser.parse(it, settings.searchEngine.queryTemplate)) {
                is OmniboxTarget.Navigate -> parsed.uri
                is OmniboxTarget.Search -> parsed.uri
                is OmniboxTarget.Reject -> DinoPages.NEW_TAB
            }
        } ?: DinoPages.NEW_TAB
        runtime.addTab(start)
        panel = null
    }

    BackHandler(enabled = panel != null || findOpen || page.canGoBack) {
        when {
            panel != null -> panel = null
            findOpen -> { findOpen = false; runtime.clearFind() }
            page.canGoBack -> runtime.goBack()
        }
    }

    Scaffold(
        modifier = modifier.fillMaxSize().onGloballyPositioned {
            if (it.size.width > 0 && it.size.height > 0) browserLaidOut = true
        },
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            Column(Modifier.statusBarsPadding().background(MaterialTheme.colorScheme.surface)) {
                if (viewModel.privateMode) {
                    Row(
                        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.secondaryContainer).padding(horizontal = 12.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Default.VisibilityOff, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Private browsing avoids Dino-managed durable history", style = MaterialTheme.typography.labelSmall)
                    }
                }
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = omnibox,
                        onValueChange = { omnibox = it.take(MAX_OMNIBOX_LENGTH) },
                        modifier = Modifier.weight(1f).onFocusChanged { omniboxFocused = it.isFocused },
                        placeholder = { Text("Search or enter address") },
                        leadingIcon = {
                            Icon(
                                if (page.url.startsWith("https://")) Icons.Default.Lock else Icons.Default.Search,
                                contentDescription = null,
                                tint = if (page.url.startsWith("https://")) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        },
                        trailingIcon = {
                            IconButton(onClick = { if (page.loading) runtime.stop() else runtime.reload() }) {
                                Icon(if (page.loading) Icons.Default.Stop else Icons.Default.Refresh, if (page.loading) "Stop" else "Reload")
                            }
                        },
                        singleLine = true,
                        shape = RectangleShape,
                        keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                            keyboardType = androidx.compose.ui.text.input.KeyboardType.Uri,
                            imeAction = androidx.compose.ui.text.input.ImeAction.Go,
                        ),
                        keyboardActions = androidx.compose.foundation.text.KeyboardActions(onGo = { submit(omnibox) }),
                    )
                    Box {
                        IconButton(onClick = { menuOpen = true }) { Icon(Icons.Default.MoreVert, "Browser menu") }
                        BrowserMenu(
                            expanded = menuOpen,
                            privateMode = viewModel.privateMode,
                            desktopMode = tabs.activeTab.desktopMode,
                            protectionDisabled = runtime.isProtectionDisabledFor(page.url, protectionBypasses),
                            onDismiss = { menuOpen = false },
                            onAction = { action ->
                                menuOpen = false
                                when (action) {
                                    MenuAction.NEW_TAB -> newTab()
                                    MenuAction.PRIVATE -> onOpenPrivate()
                                    MenuAction.BOOKMARK -> viewModel.addBookmark()
                                    MenuAction.BOOKMARKS -> panel = BrowserPanel.BOOKMARKS
                                    MenuAction.HISTORY -> panel = BrowserPanel.HISTORY
                                    MenuAction.FIND -> findOpen = true
                                    MenuAction.DESKTOP -> {
                                        val tab = viewModel.toggleDesktopMode()
                                        runtime.applyTabPreferences(tab)
                                        runtime.reload()
                                    }
                                    MenuAction.PROTECTION -> runtime.toggleProtectionForCurrentSite()
                                    MenuAction.ZOOM -> zoomOpen = true
                                    MenuAction.SHARE -> onShare(page.title, page.url)
                                    MenuAction.COPY -> onCopy(page.url)
                                    MenuAction.EXTERNAL -> runtime.openCurrentExternally()
                                    MenuAction.SETTINGS -> panel = BrowserPanel.SETTINGS
                                }
                            },
                        )
                    }
                }
                if (page.loading) LinearProgressIndicator(
                    progress = { page.progress / 100f },
                    modifier = Modifier.fillMaxWidth().height(2.dp),
                ) else Spacer(Modifier.height(2.dp))
                if (findOpen) FindBar(
                    value = findText,
                    onValueChange = { findText = it; runtime.find(it) },
                    onPrevious = { runtime.findNext(false) },
                    onNext = { runtime.findNext(true) },
                    onClose = { findOpen = false; runtime.clearFind() },
                )
            }
        },
        bottomBar = {
            BrowserBottomBar(
                canBack = page.canGoBack,
                canForward = page.canGoForward,
                tabCount = tabs.tabs.size,
                blocked = page.blockedRequests,
                blockedReason = page.lastBlockedReason,
                onProtectionInfo = {
                    viewModel.message(page.lastBlockedReason ?: "No tracker rule has matched on this page")
                },
                onBack = runtime::goBack,
                onForward = runtime::goForward,
                onHome = { runtime.load(DinoPages.NEW_TAB) },
                onNewTab = ::newTab,
                onTabs = { panel = BrowserPanel.TABS },
            )
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            val active = tabs.activeTab
            key(active.id, generation) {
                AndroidView(
                    factory = { runtime.obtain(active) },
                    update = { runtime.applyTabPreferences(active) },
                    onRelease = { it.onPause() },
                    modifier = Modifier.fillMaxSize(),
                )
            }
            page.securityMessage?.let { warning ->
                Surface(
                    color = MaterialTheme.colorScheme.errorContainer,
                    modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter),
                ) {
                    Text(warning, Modifier.padding(10.dp), color = MaterialTheme.colorScheme.onErrorContainer)
                }
            }
        }
    }

    panel?.let { selected ->
        ModalBottomSheet(onDismissRequest = { panel = null }) {
            when (selected) {
                BrowserPanel.TABS -> TabsPanel(
                    tabs = tabs,
                    onSelect = { runtime.selectTab(it); panel = null },
                    onClose = { runtime.closeTab(it) },
                    onNew = ::newTab,
                )
                BrowserPanel.BOOKMARKS -> BookmarksPanel(
                    bookmarks = bookmarks,
                    privateMode = viewModel.privateMode,
                    onOpen = { runtime.load(it); panel = null },
                    onDelete = viewModel::removeBookmark,
                )
                BrowserPanel.HISTORY -> HistoryPanel(
                    history = history,
                    privateMode = viewModel.privateMode,
                    onOpen = { runtime.load(it); panel = null },
                )
                BrowserPanel.SETTINGS -> SettingsPanel(
                    settings = settings,
                    themeCatalog = themeCatalog,
                    privateMode = viewModel.privateMode,
                    onTheme = viewModel::setTheme,
                    onReduceMotion = viewModel::setReduceMotion,
                    onMuted = viewModel::setMuted,
                    onTrackerBlocking = viewModel::setTrackerBlocking,
                    onSearchEngine = viewModel::setSearchEngine,
                    onHomepage = viewModel::setHomepage,
                    onClear = { clearConfirmation = true },
                    onReplay = { panel = null; onReplayOnboarding() },
                )
            }
            Spacer(Modifier.height(24.dp))
        }
    }

    if (zoomOpen) {
        var zoom by remember(tabs.activeTabId) { mutableFloatStateOf(tabs.activeTab.textZoom.toFloat()) }
        AlertDialog(
            onDismissRequest = { zoomOpen = false },
            icon = { Icon(Icons.Default.ZoomIn, null) },
            title = { Text("Page text zoom") },
            text = {
                Column {
                    Text("${zoom.toInt()}%")
                    Slider(value = zoom, onValueChange = { zoom = it }, valueRange = 50f..200f, steps = 5)
                }
            },
            confirmButton = {
                Button(onClick = {
                    val tab = viewModel.setTextZoom(zoom.toInt())
                    runtime.applyTabPreferences(tab)
                    zoomOpen = false
                }) { Text("APPLY") }
            },
            dismissButton = { TextButton(onClick = { zoomOpen = false }) { Text("CANCEL") } },
        )
    }

    if (clearConfirmation) {
        AlertDialog(
            onDismissRequest = { clearConfirmation = false },
            icon = { Icon(Icons.Default.Delete, null) },
            title = { Text("Clear local browser data?") },
            text = {
                Column {
                    Text("Choose data categories. This cannot be undone.")
                    ClearChoice("History and tab navigation", clearHistory) { clearHistory = it }
                    ClearChoice("Bookmarks", clearBookmarks) { clearBookmarks = it }
                    ClearChoice("Cookies", clearCookies) { clearCookies = it }
                    ClearChoice("Cache and website storage", clearCacheAndStorage) { clearCacheAndStorage = it }
                }
            },
            confirmButton = {
                Button(
                    enabled = clearHistory || clearBookmarks || clearCookies || clearCacheAndStorage,
                    onClick = {
                        clearConfirmation = false
                        runtime.clearBrowsingData(
                            clearCookies = clearCookies,
                            clearCache = clearCacheAndStorage,
                            clearStorage = clearCacheAndStorage,
                            clearNavigationHistory = clearHistory,
                        )
                        viewModel.clearPersistentData(clearHistory, clearBookmarks)
                    },
                ) { Text("CLEAR") }
            },
            dismissButton = { TextButton(onClick = { clearConfirmation = false }) { Text("CANCEL") } },
        )
    }

    downloadPrompt?.let { prompt ->
        AlertDialog(
            onDismissRequest = { runtime.respondToDownload(prompt.operationId, false) },
            icon = { Icon(Icons.Default.Security, null) },
            title = { Text("Download file?") },
            text = {
                Text(
                    "${prompt.filename}\n\nFrom ${prompt.host}. Files are untrusted; Dino will save this file without opening it." +
                        if (viewModel.privateMode) " The download will remain outside private browsing." else "",
                )
            },
            confirmButton = { Button(onClick = { runtime.respondToDownload(prompt.operationId, true) }) { Text("DOWNLOAD") } },
            dismissButton = { TextButton(onClick = { runtime.respondToDownload(prompt.operationId, false) }) { Text("CANCEL") } },
        )
    }

    permissionPrompt?.let { prompt ->
        AlertDialog(
            onDismissRequest = { permissions.respond(prompt.operationId, false) },
            icon = { Icon(Icons.Default.Security, null) },
            title = { Text("Website permission") },
            text = { Text("${prompt.origin}\n\nAllow access to ${prompt.capabilities.joinToString()} for this request?") },
            confirmButton = { Button(onClick = { permissions.respond(prompt.operationId, true) }) { Text("ALLOW") } },
            dismissButton = { TextButton(onClick = { permissions.respond(prompt.operationId, false) }) { Text("DENY") } },
        )
    }
}

private enum class MenuAction { NEW_TAB, PRIVATE, BOOKMARK, BOOKMARKS, HISTORY, FIND, DESKTOP, PROTECTION, ZOOM, SHARE, COPY, EXTERNAL, SETTINGS }

@Composable
private fun BrowserMenu(
    expanded: Boolean,
    privateMode: Boolean,
    desktopMode: Boolean,
    protectionDisabled: Boolean,
    onDismiss: () -> Unit,
    onAction: (MenuAction) -> Unit,
) {
    DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
        MenuItem("New tab", Icons.Default.Add) { onAction(MenuAction.NEW_TAB) }
        if (!privateMode) MenuItem("New private window", Icons.Default.VisibilityOff) { onAction(MenuAction.PRIVATE) }
        if (!privateMode) MenuItem("Bookmark page", Icons.Default.StarBorder) { onAction(MenuAction.BOOKMARK) }
        if (!privateMode) MenuItem("Bookmarks", Icons.Default.Bookmark) { onAction(MenuAction.BOOKMARKS) }
        if (!privateMode) MenuItem("History", Icons.Default.History) { onAction(MenuAction.HISTORY) }
        MenuItem("Find in page", Icons.Default.Search) { onAction(MenuAction.FIND) }
        MenuItem(if (desktopMode) "Use mobile site" else "Use desktop site", Icons.Default.Computer) { onAction(MenuAction.DESKTOP) }
        MenuItem(if (protectionDisabled) "Enable protection for site" else "Disable protection for site", Icons.Default.Security) { onAction(MenuAction.PROTECTION) }
        MenuItem("Text zoom", Icons.Default.ZoomIn) { onAction(MenuAction.ZOOM) }
        MenuItem("Share", Icons.Default.Share) { onAction(MenuAction.SHARE) }
        MenuItem("Copy link", Icons.Default.ContentCopy) { onAction(MenuAction.COPY) }
        MenuItem("Open externally", Icons.AutoMirrored.Filled.OpenInNew) { onAction(MenuAction.EXTERNAL) }
        MenuItem("Settings", Icons.Default.Settings) { onAction(MenuAction.SETTINGS) }
    }
}

@Composable
private fun MenuItem(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    DropdownMenuItem(
        text = { Text(label) },
        leadingIcon = { Icon(icon, null) },
        onClick = onClick,
    )
}

@Composable
private fun FindBar(
    value: String,
    onValueChange: (String) -> Unit,
    onPrevious: () -> Unit,
    onNext: () -> Unit,
    onClose: () -> Unit,
) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        OutlinedTextField(
            value = value,
            onValueChange = { onValueChange(it.take(512)) },
            modifier = Modifier.weight(1f),
            placeholder = { Text("Find in page") },
            singleLine = true,
        )
        IconButton(onClick = onPrevious) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Previous match") }
        IconButton(onClick = onNext) { Icon(Icons.AutoMirrored.Filled.ArrowForward, "Next match") }
        IconButton(onClick = onClose) { Icon(Icons.Default.Close, "Close find") }
    }
}

@Composable
private fun BrowserBottomBar(
    canBack: Boolean,
    canForward: Boolean,
    tabCount: Int,
    blocked: Int,
    blockedReason: String?,
    onProtectionInfo: () -> Unit,
    onBack: () -> Unit,
    onForward: () -> Unit,
    onHome: () -> Unit,
    onNewTab: () -> Unit,
    onTabs: () -> Unit,
) {
    Surface(tonalElevation = 5.dp) {
        Row(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 4.dp, vertical = 3.dp),
            horizontalArrangement = Arrangement.SpaceAround,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack, enabled = canBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back") }
            IconButton(onClick = onForward, enabled = canForward) { Icon(Icons.AutoMirrored.Filled.ArrowForward, "Forward") }
            IconButton(onClick = onHome) { Icon(Icons.Default.Home, "New-tab home") }
            IconButton(onClick = onNewTab) { Icon(Icons.Default.Add, "New tab") }
            Box {
                IconButton(onClick = onTabs) { Icon(Icons.Default.Tab, "Tabs, $tabCount open") }
                Text(
                    "$tabCount",
                    style = MaterialTheme.typography.labelSmall,
                    modifier = Modifier.align(Alignment.Center),
                )
            }
            if (blocked > 0) {
                Box {
                    IconButton(onClick = onProtectionInfo) {
                        Icon(
                            Icons.Default.Security,
                            "Trackers blocked. Last match: ${blockedReason ?: "rule unavailable"}",
                            tint = MaterialTheme.colorScheme.primary,
                        )
                    }
                    Text(
                        blocked.toString(),
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.align(Alignment.BottomEnd),
                    )
                }
            }
        }
    }
}

@Composable
private fun TabsPanel(tabs: TabState, onSelect: (Long) -> Unit, onClose: (Long) -> Unit, onNew: () -> Unit) {
    PanelHeader("OPEN TABS", Icons.Default.Tab)
    LazyColumn(Modifier.fillMaxHeight(.72f)) {
        items(tabs.tabs, key = { it.id }) { tab ->
            Row(
                Modifier.fillMaxWidth().background(
                    if (tab.id == tabs.activeTabId) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface,
                ).padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TextButton(onClick = { onSelect(tab.id) }, modifier = Modifier.weight(1f)) {
                    Column(Modifier.fillMaxWidth()) {
                        Text(tab.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(tab.url, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                IconButton(onClick = { onClose(tab.id) }, enabled = tabs.tabs.size > 1) { Icon(Icons.Default.Close, "Close tab") }
            }
            HorizontalDivider()
        }
        item { OutlinedButton(onClick = onNew, Modifier.fillMaxWidth().padding(12.dp)) { Text("NEW TAB") } }
    }
}

@Composable
private fun BookmarksPanel(
    bookmarks: List<dev.dino.browser.data.BookmarkEntity>,
    privateMode: Boolean,
    onOpen: (String) -> Unit,
    onDelete: (String) -> Unit,
) {
    PanelHeader("BOOKMARKS", Icons.Default.Bookmark)
    if (privateMode || bookmarks.isEmpty()) EmptyPanel(if (privateMode) "Disabled in private browsing" else "No bookmarks yet")
    LazyColumn(Modifier.fillMaxHeight(.7f)) {
        items(bookmarks, key = { it.url }) { item ->
            Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { onOpen(item.url) }, Modifier.weight(1f)) {
                    Column(Modifier.fillMaxWidth()) {
                        Text(item.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(item.url, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                IconButton(onClick = { onDelete(item.url) }) { Icon(Icons.Default.Delete, "Delete bookmark") }
            }
        }
    }
}

@Composable
private fun HistoryPanel(
    history: List<dev.dino.browser.data.HistoryEntity>,
    privateMode: Boolean,
    onOpen: (String) -> Unit,
) {
    PanelHeader("HISTORY", Icons.Default.History)
    if (privateMode || history.isEmpty()) {
        EmptyPanel(if (privateMode) "Private browsing avoids Dino-managed durable history" else "No history yet")
    }
    LazyColumn(Modifier.fillMaxHeight(.7f)) {
        items(history, key = { it.id }) { item ->
            TextButton(onClick = { onOpen(item.url) }, Modifier.fillMaxWidth().padding(horizontal = 8.dp)) {
                Column(Modifier.fillMaxWidth()) {
                    Text(item.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(item.url, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

@Composable
private fun SettingsPanel(
    settings: dev.dino.browser.data.AppSettings,
    themeCatalog: ThemeCatalog,
    privateMode: Boolean,
    onTheme: (ThemeId) -> Unit,
    onReduceMotion: (Boolean) -> Unit,
    onMuted: (Boolean) -> Unit,
    onTrackerBlocking: (Boolean) -> Unit,
    onSearchEngine: (SearchEngine) -> Unit,
    onHomepage: (String) -> Unit,
    onClear: () -> Unit,
    onReplay: () -> Unit,
) {
    var homepage by remember(settings.homepage) { mutableStateOf(settings.homepage) }
    PanelHeader("SETTINGS", Icons.Default.Settings)
    LazyColumn(Modifier.fillMaxHeight(.78f).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Text("THEME", style = MaterialTheme.typography.titleMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                themeCatalog.themes.forEach { theme ->
                    FilterChip(
                        selected = settings.theme == theme.id,
                        onClick = { if (!privateMode) onTheme(theme.id) },
                        label = { Text(theme.displayName) },
                        enabled = !privateMode,
                    )
                }
            }
        }
        item {
            Text("DINOSAURS", style = MaterialTheme.typography.titleMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                themeCatalog.dinosaurs.forEach { dinosaur ->
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        DinoGlyph(dinosaur, Modifier.size(72.dp), MaterialTheme.colorScheme.primary)
                        Text(dinosaur.displayName, style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }
        item { SettingSwitch("Block known tracker domains", settings.trackerBlocking, !privateMode, onTrackerBlocking) }
        item { SettingSwitch("Reduce motion and horror effects", settings.reduceMotion, !privateMode, onReduceMotion) }
        item { SettingSwitch("Mute awakening haptics", settings.muted, !privateMode, onMuted) }
        item {
            Text("SEARCH ENGINE", style = MaterialTheme.typography.titleMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SearchEngine.entries.forEach { engine ->
                    FilterChip(
                        selected = settings.searchEngine == engine,
                        onClick = { if (!privateMode) onSearchEngine(engine) },
                        label = { Text(engine.displayName) },
                        enabled = !privateMode,
                    )
                }
            }
        }
        item {
            OutlinedTextField(
                value = homepage,
                onValueChange = { homepage = it.take(MAX_OMNIBOX_LENGTH) },
                label = { Text("Homepage (blank uses local new tab)") },
                modifier = Modifier.fillMaxWidth(),
                enabled = !privateMode,
                singleLine = true,
            )
            Button(onClick = { onHomepage(homepage) }, enabled = !privateMode, modifier = Modifier.padding(top = 6.dp)) { Text("SAVE HOMEPAGE") }
        }
        item {
            OutlinedButton(onClick = onReplay, enabled = !privateMode, modifier = Modifier.fillMaxWidth()) { Text("REPLAY AWAKENING") }
            Button(onClick = onClear, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) { Text("CLEAR BROWSING DATA") }
            Text(
                if (privateMode) {
                    "Dino requests private profile cleanup on normal close. Downloads and external apps remain outside private browsing."
                } else {
                    "No account · no analytics · local history"
                },
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.padding(vertical = 12.dp),
            )
        }
    }
}

@Composable
private fun SettingSwitch(label: String, checked: Boolean, enabled: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f))
        Switch(checked, onCheckedChange = onChange, enabled = enabled)
    }
}

@Composable
private fun PanelHeader(title: String, icon: androidx.compose.ui.graphics.vector.ImageVector) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, tint = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.width(10.dp))
        Text(title, style = MaterialTheme.typography.headlineSmall)
    }
}

@Composable
private fun EmptyPanel(text: String) {
    Text(text, Modifier.fillMaxWidth().padding(24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun ClearChoice(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(checked = checked, onCheckedChange = onCheckedChange)
        Text(label)
    }
}
