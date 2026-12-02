package dev.dino.browser.browser

import android.app.DownloadManager
import android.content.Intent
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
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
import dev.dino.browser.game.DinoFreePlay
import dev.dino.browser.ui.dino.DinoGlyph
import dev.dino.browser.ui.pixel.PixelIcons
import dev.dino.browser.ui.pixel.PixelShape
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
    val context = LocalContext.current
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    // Plain remember keeps private addresses out of the state Android saves to disk.
    var omnibox by remember { mutableStateOf("") }
    var omniboxFocused by remember { mutableStateOf(false) }
    var playing by remember { mutableStateOf(false) }
    var menuOpen by remember { mutableStateOf(false) }
    var panel by remember { mutableStateOf<BrowserPanel?>(null) }
    var findOpen by remember { mutableStateOf(false) }
    var findText by remember { mutableStateOf("") }
    var browserLaidOut by remember { mutableStateOf(false) }
    var zoomOpen by remember { mutableStateOf(false) }
    var clearConfirmation by remember { mutableStateOf(false) }
    var clearHistory by rememberSaveable { mutableStateOf(true) }
    var clearBookmarks by rememberSaveable { mutableStateOf(true) }
    var clearCookies by rememberSaveable { mutableStateOf(true) }
    var clearCacheAndStorage by rememberSaveable { mutableStateOf(true) }
    val activePrivate = viewModel.privateMode || tabs.activeTab.privateMode

    LaunchedEffect(page.url, omniboxFocused) {
        if (!omniboxFocused) omnibox = if (DinoPages.isLocal(page.url)) "" else page.url
    }
    LaunchedEffect(tabs.activeTabId, page.url) {
        playing = false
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

    fun newTab(privateTab: Boolean = false) {
        val start = settings.homepage.takeIf { it.isNotBlank() }?.let {
            when (val parsed = OmniboxParser.parse(it, settings.searchEngine.queryTemplate)) {
                is OmniboxTarget.Navigate -> parsed.uri
                is OmniboxTarget.Search -> parsed.uri
                is OmniboxTarget.Reject -> DinoPages.NEW_TAB
            }
        } ?: DinoPages.NEW_TAB
        runtime.addTab(if (privateTab) DinoPages.NEW_TAB else start, privateTab)
        panel = null
    }

    BackHandler(enabled = playing || panel != null || findOpen || page.canGoBack) {
        when {
            panel != null -> panel = null
            playing -> playing = false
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
            Column(Modifier.background(MaterialTheme.colorScheme.surfaceVariant).statusBarsPadding()) {
                if (activePrivate) {
                    Row(
                        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.secondaryContainer).padding(horizontal = 12.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(PixelIcons.Private, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(
                            if (viewModel.privateMode) "Private browsing avoids Dino-managed durable history"
                            else "Private tab. Its history, cookies, and site data are deleted when private tabs close.",
                            style = MaterialTheme.typography.labelSmall,
                        )
                    }
                }
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = {
                        focusManager.clearFocus()
                        playing = !playing
                    }) {
                        themeCatalog.dinosaurs.firstOrNull { it.id.value == "tyrannosaurus" }?.let { mascot ->
                            DinoGlyph(mascot, Modifier.size(width = 40.dp, height = 25.dp))
                        }
                    }
                    Omnibox(
                        value = omnibox,
                        url = page.url,
                        loading = page.loading,
                        focused = omniboxFocused,
                        onValueChange = { omnibox = it.take(MAX_OMNIBOX_LENGTH) },
                        onFocusChange = { omniboxFocused = it },
                        onSubmit = { submit(omnibox) },
                        onReload = { if (page.loading) runtime.stop() else runtime.reload() },
                        modifier = Modifier.weight(1f),
                    )
                    TabCountButton(tabs.tabs.size, activePrivate) { panel = BrowserPanel.TABS }
                    Box {
                        IconButton(onClick = { menuOpen = true }) { Icon(PixelIcons.Menu, "Browser menu") }
                        BrowserMenu(
                            expanded = menuOpen,
                            privateMode = activePrivate,
                            canOpenPrivate = !viewModel.privateMode,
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
                                    MenuAction.DOWNLOADS -> runCatching {
                                        context.startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS))
                                    }.onFailure { viewModel.message("No downloads app is available") }
                                    MenuAction.SETTINGS -> panel = BrowserPanel.SETTINGS
                                }
                            },
                        )
                    }
                }
                if (page.loading) LinearProgressIndicator(
                    progress = { page.progress / 100f },
                    modifier = Modifier.fillMaxWidth().height(4.dp),
                    strokeCap = StrokeCap.Butt,
                    gapSize = 0.dp,
                    drawStopIndicator = {},
                ) else Spacer(Modifier.height(4.dp))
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
                blocked = page.blockedRequests,
                blockedReason = page.lastBlockedReason,
                onProtectionInfo = {
                    viewModel.message(page.lastBlockedReason ?: "No tracker rule has matched on this page")
                },
                onBack = runtime::goBack,
                onForward = runtime::goForward,
                onHome = { runtime.load(DinoPages.NEW_TAB) },
                // In a private tab, + opens another private tab.
                onNewTab = { newTab(privateTab = activePrivate) },
            )
        },
    ) { padding ->
        Box(
            // Keeps text boxes above the keyboard, without counting the bottom bar twice.
            Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).imePadding().onPreviewKeyEvent { event ->
                // Only sees keys while the page area has focus, so typing in the toolbar is unaffected.
                val start = !playing && DinoPages.classify(page.url) == DinoPage.NEW_TAB &&
                    event.type == KeyEventType.KeyDown && event.key == Key.Spacebar
                if (start) playing = true
                start
            },
        ) {
            val active = tabs.activeTab
            key(active.id, generation) {
                AndroidView(
                    factory = { runtime.obtain(active) },
                    update = { runtime.applyTabPreferences(active) },
                    onRelease = runtime::onViewReleased,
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
            if (playing) {
                DinoFreePlay(
                    paused = panel != null || menuOpen || omniboxFocused || findOpen || zoomOpen ||
                        clearConfirmation || downloadPrompt != null || permissionPrompt != null,
                    onClose = { playing = false },
                )
            }
        }
    }

    panel?.let { selected ->
        ModalBottomSheet(
            onDismissRequest = { panel = null },
            containerColor = MaterialTheme.colorScheme.surface,
            shape = PixelShape.Large,
        ) {
            when (selected) {
                BrowserPanel.TABS -> TabsPanel(
                    tabs = tabs,
                    onSelect = { runtime.selectTab(it); panel = null },
                    onClose = { runtime.closeTab(it) },
                    onNew = { newTab() },
                    onNewPrivate = if (viewModel.privateMode) null else ({ panel = null; onOpenPrivate() }),
                    onCloseAllPrivate = if (viewModel.privateMode) null else ({ runtime.closeAllPrivateTabs() }),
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
            shape = PixelShape.Large,
            onDismissRequest = { zoomOpen = false },
            icon = { Icon(PixelIcons.Zoom, null) },
            title = { Text("Page text zoom") },
            text = {
                Column {
                    Text("${zoom.toInt()}%")
                    Slider(value = zoom, onValueChange = { zoom = it }, valueRange = 50f..200f, steps = 5)
                }
            },
            confirmButton = {
                Button(shape = PixelShape.Small, onClick = {
                    val tab = viewModel.setTextZoom(zoom.toInt())
                    runtime.applyTabPreferences(tab)
                    zoomOpen = false
                }) { Text("Apply") }
            },
            dismissButton = { TextButton(onClick = { zoomOpen = false }) { Text("Cancel") } },
        )
    }

    if (clearConfirmation) {
        AlertDialog(
            shape = PixelShape.Large,
            onDismissRequest = { clearConfirmation = false },
            icon = { Icon(PixelIcons.Delete, null) },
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
                    shape = PixelShape.Small,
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
                ) { Text("Clear") }
            },
            dismissButton = { TextButton(onClick = { clearConfirmation = false }) { Text("Cancel") } },
        )
    }

    downloadPrompt?.let { prompt ->
        AlertDialog(
            shape = PixelShape.Large,
            onDismissRequest = { runtime.respondToDownload(prompt.operationId, false) },
            icon = { Icon(PixelIcons.Shield, null) },
            title = { Text("Download file?") },
            text = {
                Text(
                    "${prompt.filename}\n\nFrom ${prompt.host}. Files are untrusted; Dino will save this file without opening it." +
                        if (viewModel.privateMode) " The download will remain outside private browsing." else "",
                )
            },
            confirmButton = { Button(shape = PixelShape.Small, onClick = { runtime.respondToDownload(prompt.operationId, true) }) { Text("Download") } },
            dismissButton = { TextButton(onClick = { runtime.respondToDownload(prompt.operationId, false) }) { Text("Cancel") } },
        )
    }

    permissionPrompt?.let { prompt ->
        AlertDialog(
            shape = PixelShape.Large,
            onDismissRequest = { permissions.respond(prompt.operationId, false) },
            icon = { Icon(PixelIcons.Shield, null) },
            title = { Text("Website permission") },
            text = { Text("${prompt.origin}\n\nAllow access to ${prompt.capabilities.joinToString()} for this request?") },
            confirmButton = { Button(shape = PixelShape.Small, onClick = { permissions.respond(prompt.operationId, true) }) { Text("Allow") } },
            dismissButton = { TextButton(onClick = { permissions.respond(prompt.operationId, false) }) { Text("Deny") } },
        )
    }
}

/** Pill-shaped address bar. The outer shape shows through as a stepped focus border. */
@Composable
private fun Omnibox(
    value: String,
    url: String,
    loading: Boolean,
    focused: Boolean,
    onValueChange: (String) -> Unit,
    onFocusChange: (Boolean) -> Unit,
    onSubmit: () -> Unit,
    onReload: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = MaterialTheme.colorScheme
    val placeholder = "Search or type a URL"
    Row(
        modifier
            .height(48.dp)
            .background(if (focused) colors.primary else colors.background, PixelShape.Large)
            .padding(2.dp)
            .background(colors.background, PixelShape.Large)
            .padding(start = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val icon = when {
            DinoPages.isLocal(url) -> PixelIcons.Search
            url.startsWith("https://") -> PixelIcons.Lock
            else -> PixelIcons.Warning
        }
        Icon(icon, contentDescription = null, tint = colors.onSurfaceVariant, modifier = Modifier.size(22.dp))
        Spacer(Modifier.width(12.dp))
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier
                .weight(1f)
                .onFocusChanged { onFocusChange(it.isFocused) }
                .semantics { contentDescription = "Address and search" },
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.onBackground),
            cursorBrush = SolidColor(colors.primary),
            singleLine = true,
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                keyboardType = androidx.compose.ui.text.input.KeyboardType.Uri,
                imeAction = androidx.compose.ui.text.input.ImeAction.Go,
            ),
            keyboardActions = androidx.compose.foundation.text.KeyboardActions(onGo = { onSubmit() }),
            decorationBox = { field ->
                Box(contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty()) {
                        Text(
                            placeholder,
                            color = colors.onSurfaceVariant,
                            style = MaterialTheme.typography.bodyLarge,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    field()
                }
            },
        )
        IconButton(onClick = onReload) {
            Icon(if (loading) PixelIcons.Close else PixelIcons.Reload, if (loading) "Stop" else "Reload")
        }
    }
}

/** Square tab counter. */
@Composable
private fun TabCountButton(count: Int, privateTab: Boolean, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    IconButton(onClick = onClick, modifier = Modifier.semantics { contentDescription = "Tabs, $count open" + if (privateTab) ", private tab" else "" }) {
        Box(Modifier.size(30.dp)) {
            Box(
                Modifier
                    .size(26.dp)
                    .align(Alignment.Center)
                    .background(colors.onSurface, PixelShape.Small)
                    .padding(2.dp)
                    .background(colors.surfaceVariant, PixelShape.Small),
                contentAlignment = Alignment.Center,
            ) {
                Text(count.toString(), style = MaterialTheme.typography.labelSmall, color = colors.onSurface)
            }
            // A small mask shows that the open tab is private.
            if (privateTab) {
                Icon(
                    PixelIcons.Private,
                    null,
                    tint = colors.onSurface,
                    modifier = Modifier.size(14.dp).align(Alignment.TopEnd).background(colors.surfaceVariant),
                )
            }
        }
    }
}

private enum class MenuAction { NEW_TAB, PRIVATE, BOOKMARK, BOOKMARKS, HISTORY, DOWNLOADS, FIND, DESKTOP, PROTECTION, ZOOM, SHARE, COPY, EXTERNAL, SETTINGS }

@Composable
private fun BrowserMenu(
    expanded: Boolean,
    privateMode: Boolean,
    canOpenPrivate: Boolean,
    desktopMode: Boolean,
    protectionDisabled: Boolean,
    onDismiss: () -> Unit,
    onAction: (MenuAction) -> Unit,
) {
    DropdownMenu(
        expanded = expanded,
        onDismissRequest = onDismiss,
        modifier = Modifier.width(270.dp),
        shape = PixelShape.Large,
        containerColor = MaterialTheme.colorScheme.background,
    ) {
        MenuItem("New tab") { onAction(MenuAction.NEW_TAB) }
        if (canOpenPrivate) MenuItem("New private tab") { onAction(MenuAction.PRIVATE) }
        MenuDivider()
        if (!privateMode) {
            MenuItem("History") { onAction(MenuAction.HISTORY) }
            MenuItem("Bookmarks") { onAction(MenuAction.BOOKMARKS) }
            MenuItem("Bookmark this page") { onAction(MenuAction.BOOKMARK) }
        }
        MenuItem("Downloads") { onAction(MenuAction.DOWNLOADS) }
        MenuDivider()
        MenuItem("Find in page") { onAction(MenuAction.FIND) }
        MenuItem("Text zoom") { onAction(MenuAction.ZOOM) }
        MenuItem(if (desktopMode) "Use mobile site" else "Use desktop site") { onAction(MenuAction.DESKTOP) }
        MenuItem(if (protectionDisabled) "Turn on protection for site" else "Turn off protection for site") { onAction(MenuAction.PROTECTION) }
        MenuDivider()
        MenuItem("Share") { onAction(MenuAction.SHARE) }
        MenuItem("Copy link") { onAction(MenuAction.COPY) }
        MenuItem("Open in another app") { onAction(MenuAction.EXTERNAL) }
        MenuDivider()
        MenuItem("Settings") { onAction(MenuAction.SETTINGS) }
    }
}

@Composable
private fun MenuItem(label: String, onClick: () -> Unit) {
    DropdownMenuItem(
        text = { Text(label, style = MaterialTheme.typography.bodyLarge) },
        onClick = onClick,
    )
}

@Composable
private fun MenuDivider() {
    HorizontalDivider(
        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
        thickness = 2.dp,
        color = MaterialTheme.colorScheme.surfaceVariant,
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
        IconButton(onClick = onPrevious) { Icon(PixelIcons.Back, "Previous match") }
        IconButton(onClick = onNext) { Icon(PixelIcons.Forward, "Next match") }
        IconButton(onClick = onClose) { Icon(PixelIcons.Close, "Close find") }
    }
}

@Composable
private fun BrowserBottomBar(
    canBack: Boolean,
    canForward: Boolean,
    blocked: Int,
    blockedReason: String?,
    onProtectionInfo: () -> Unit,
    onBack: () -> Unit,
    onForward: () -> Unit,
    onHome: () -> Unit,
    onNewTab: () -> Unit,
) {
    Surface(color = MaterialTheme.colorScheme.surfaceVariant) {
        Row(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 4.dp, vertical = 3.dp),
            horizontalArrangement = Arrangement.SpaceAround,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack, enabled = canBack) { Icon(PixelIcons.Back, "Back") }
            IconButton(onClick = onForward, enabled = canForward) { Icon(PixelIcons.Forward, "Forward") }
            IconButton(onClick = onHome) { Icon(PixelIcons.Home, "New-tab home") }
            IconButton(onClick = onNewTab) { Icon(PixelIcons.Plus, "New tab") }
            if (blocked > 0) {
                Box {
                    IconButton(onClick = onProtectionInfo) {
                        Icon(
                            PixelIcons.Shield,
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
private fun TabsPanel(
    tabs: TabState,
    onSelect: (Long) -> Unit,
    onClose: (Long) -> Unit,
    onNew: () -> Unit,
    onNewPrivate: (() -> Unit)?,
    onCloseAllPrivate: (() -> Unit)?,
) {
    val privateCount = tabs.tabs.count { it.privateMode }
    PanelHeader("Tabs", PixelIcons.Dino)
    LazyColumn(Modifier.fillMaxHeight(.72f)) {
        items(tabs.tabs, key = { it.id }) { tab ->
            val colors = MaterialTheme.colorScheme
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp).background(
                    when {
                        tab.id == tabs.activeTabId -> colors.secondaryContainer
                        tab.privateMode -> colors.surfaceVariant
                        else -> colors.background
                    },
                    PixelShape.Large,
                ).padding(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (tab.privateMode) Icon(PixelIcons.Private, "Private tab", modifier = Modifier.padding(start = 4.dp).size(18.dp))
                TextButton(onClick = { onSelect(tab.id) }, modifier = Modifier.weight(1f)) {
                    Column(Modifier.fillMaxWidth()) {
                        Text(tab.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(tab.url, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                IconButton(onClick = { onClose(tab.id) }, enabled = tabs.tabs.size > 1) { Icon(PixelIcons.Close, "Close tab") }
            }
        }
        item {
            Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onNew, modifier = Modifier.weight(1f), shape = PixelShape.Small) { Text("New tab") }
                onNewPrivate?.let { open ->
                    FilledTonalButton(onClick = open, modifier = Modifier.weight(1f), shape = PixelShape.Small) { Text("Private tab") }
                }
            }
        }
        if (privateCount > 0 && onCloseAllPrivate != null) {
            item {
                OutlinedButton(
                    onClick = onCloseAllPrivate,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp),
                    shape = PixelShape.Small,
                ) { Text(if (privateCount == 1) "Close private tab" else "Close all $privateCount private tabs") }
            }
        }
    }
}

@Composable
private fun BookmarksPanel(
    bookmarks: List<dev.dino.browser.data.BookmarkEntity>,
    privateMode: Boolean,
    onOpen: (String) -> Unit,
    onDelete: (String) -> Unit,
) {
    PanelHeader("Bookmarks", PixelIcons.Bookmark)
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
                IconButton(onClick = { onDelete(item.url) }) { Icon(PixelIcons.Delete, "Delete bookmark") }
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
    PanelHeader("History", PixelIcons.History)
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
    val context = LocalContext.current
    var homepage by remember(settings.homepage) { mutableStateOf(settings.homepage) }
    PanelHeader("Settings", PixelIcons.Settings)
    LazyColumn(Modifier.fillMaxHeight(.78f).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Text("Theme", style = MaterialTheme.typography.titleMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                themeCatalog.themes.forEach { theme ->
                    FilterChip(
                        shape = PixelShape.Small,
                        selected = settings.theme == theme.id,
                        onClick = { if (!privateMode) onTheme(theme.id) },
                        label = { Text(theme.displayName) },
                        enabled = !privateMode,
                    )
                }
            }
        }
        item {
            Text("Dinosaurs", style = MaterialTheme.typography.titleMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                themeCatalog.dinosaurs.forEach { dinosaur ->
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        DinoGlyph(dinosaur, Modifier.size(width = 112.dp, height = 70.dp))
                        Text(dinosaur.displayName, style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }
        item { SettingSwitch("Block known tracker domains", settings.trackerBlocking, !privateMode, onTrackerBlocking) }
        item { SettingSwitch("Reduce motion", settings.reduceMotion, !privateMode, onReduceMotion) }
        item { SettingSwitch("Mute awakening haptics", settings.muted, !privateMode, onMuted) }
        item {
            Text("Search engine", style = MaterialTheme.typography.titleMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SearchEngine.entries.forEach { engine ->
                    FilterChip(
                        shape = PixelShape.Small,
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
            Button(shape = PixelShape.Small, onClick = { onHomepage(homepage) }, enabled = !privateMode, modifier = Modifier.padding(top = 6.dp)) { Text("Save homepage") }
        }
        item {
            FilledTonalButton(
                onClick = {
                    runCatching { context.startActivity(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)) }
                },
                enabled = !privateMode,
                modifier = Modifier.fillMaxWidth(),
                shape = PixelShape.Small,
            ) { Text("Set as default browser") }
            FilledTonalButton(onClick = onReplay, enabled = !privateMode, modifier = Modifier.fillMaxWidth(), shape = PixelShape.Small) { Text("Replay awakening") }
            Button(shape = PixelShape.Small, onClick = onClear, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) { Text("Clear browsing data") }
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
