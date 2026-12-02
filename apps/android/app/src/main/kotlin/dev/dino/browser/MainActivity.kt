package dev.dino.browser

import kotlinx.coroutines.launch
import androidx.lifecycle.lifecycleScope
import androidx.activity.result.contract.ActivityResultContracts
import android.view.WindowManager
import android.os.Build
import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.dino.browser.browser.BrowserRuntime
import dev.dino.browser.browser.BrowserScreen
import dev.dino.browser.browser.BrowserViewModel
import dev.dino.browser.browser.DinoPages
import dev.dino.browser.browser.PrivateProfile
import dev.dino.browser.browser.PrivateTabsNotification
import dev.dino.browser.browser.DownloadController
import dev.dino.browser.browser.FileChooserController
import dev.dino.browser.browser.MainCoordinatorViewModel
import dev.dino.browser.browser.NavigationDecision
import dev.dino.browser.browser.NavigationPolicy
import dev.dino.browser.browser.OnboardingPersistenceStatus
import dev.dino.browser.browser.SitePermissionController
import dev.dino.browser.browser.TabSessionStore
import dev.dino.browser.contracts.SharedContractSnapshot
import dev.dino.browser.onboarding.AwakeningState
import dev.dino.browser.onboarding.OnboardingScreen
import dev.dino.browser.ui.splash.DinoSplash
import dev.dino.browser.ui.theme.DinoTheme

class MainActivity : ComponentActivity() {
    private val dinoApplication get() = application as DinoApplication
    private val applicationContainer get() = dinoApplication.container
    private val coordinator: MainCoordinatorViewModel by viewModels {
        MainCoordinatorViewModel.Factory(applicationContainer.settings)
    }
    private val browserViewModel: BrowserViewModel by viewModels {
        BrowserViewModel.Factory(applicationContainer.browsing, applicationContainer.settings, privateMode = false)
    }

    private val tabSession by lazy { TabSessionStore(applicationContext) }
    private lateinit var permissions: SitePermissionController
    private lateinit var fileChooser: FileChooserController
    private lateinit var downloads: DownloadController
    private lateinit var runtime: BrowserRuntime
    private var privateTabCount = 0
    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted && privateTabCount > 0) PrivateTabsNotification.show(this, privateTabCount)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val contracts = dinoApplication.sharedContracts
        browserViewModel.restoreSession(tabSession.load())
        permissions = SitePermissionController(this, browserViewModel::message)
        fileChooser = FileChooserController(this, browserViewModel::message)
        downloads = DownloadController(this, browserViewModel::message)
        runtime = BrowserRuntime(
            activity = this,
            viewModel = browserViewModel,
            permissions = permissions,
            fileChooser = fileChooser,
            downloads = downloads,
            trackerMatcherProvider = contracts::currentTrackerMatcher,
        )
        // Only on a real launch. A rebuilt screen would open the same link again.
        if (savedInstanceState == null) openLink(intent)
        watchPrivateTabs()
        // A link from another app opens straight away, without the opening animation.
        val showSplash = savedInstanceState == null && intent?.action != Intent.ACTION_VIEW

        setContent {
            val settings by coordinator.settings.collectAsStateWithLifecycle()
            val contractSnapshot by contracts.snapshot.collectAsStateWithLifecycle()
            val onboarding by coordinator.onboarding.collectAsStateWithLifecycle()
            LaunchedEffect(settings.loaded, settings.onboardingComplete) {
                if (settings.loaded) coordinator.initialize(settings.onboardingComplete)
            }
            LaunchedEffect(contractSnapshot.diagnostics) {
                if (contractSnapshot.diagnostics.isNotEmpty()) {
                    browserViewModel.message("Bundled shared settings were invalid; safe defaults are active")
                }
            }
            LaunchedEffect(onboarding.persistenceStatus) {
                if (onboarding.persistenceStatus == OnboardingPersistenceStatus.FAILED) {
                    browserViewModel.message("Onboarding completion could not be saved yet; Dino will retry safely")
                }
            }
            var splashState by rememberSaveable { mutableIntStateOf(if (showSplash) SPLASH_PLAYING else SPLASH_DONE) }
            DinoTheme(contractSnapshot.themeCatalog.theme(settings.theme)) {
                // One splash stays on top the whole time. The app appears underneath once it starts to fade.
                Box(Modifier.fillMaxSize()) {
                    if (splashState != SPLASH_PLAYING) {
                        if (!settings.loaded || !onboarding.initialized) {
                            BootScreen()
                        } else {
                            DinoApp(
                                coordinator = coordinator,
                                browserViewModel = browserViewModel,
                                runtime = runtime,
                                permissions = permissions,
                                contracts = contractSnapshot,
                                onOpenPrivate = ::openPrivateWindow,
                                onShare = ::sharePage,
                                onCopy = ::copyLink,
                            )
                        }
                    }
                    if (splashState != SPLASH_DONE) {
                        DinoSplash(onReveal = { splashState = SPLASH_FADING }, onFinished = { splashState = SPLASH_DONE })
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        openLink(intent)
    }

    /** Opens a link from another app in a new tab. The address is checked like any other. */
    private fun openLink(intent: Intent?) {
        if (intent?.action != Intent.ACTION_VIEW) return
        val url = intent.dataString ?: return
        when (val decision = NavigationPolicy.evaluate(url)) {
            is NavigationDecision.Allow -> if (!DinoPages.isLocal(url)) runtime.addTab(decision.url)
            is NavigationDecision.Block -> browserViewModel.message(decision.reason)
        }
    }

    override fun onStop() {
        tabSession.save(browserViewModel.tabs.value)
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        if (::runtime.isInitialized) runtime.onResume()
        coordinator.retryPendingCompletion()
    }

    override fun onPause() {
        coordinator.suspended()
        if (::runtime.isInitialized) runtime.onPause()
        super.onPause()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (::runtime.isInitialized) runtime.onTrimMemory(level)
    }

    override fun onDestroy() {
        dinoApplication.closePrivateTabs = null
        if (::runtime.isInitialized) runtime.destroyAll()
        // Leaving Dino ends the private session. A rebuilt screen keeps its private tabs.
        if (isFinishing && privateTabCount > 0) {
            PrivateTabsNotification.cancel(this)
            PrivateProfile.erase(this)
        }
        super.onDestroy()
    }

    /**
     * Keeps the notification, the private profile, and screen privacy in step with the open tabs.
     * While a private tab is on screen, Android shows a blank preview in recent apps and blocks screenshots.
     */
    private fun watchPrivateTabs() {
        // Clears anything left by private tabs that were open when Dino last stopped unexpectedly.
        if (browserViewModel.tabs.value.tabs.none { it.privateMode }) PrivateProfile.erase(this)
        dinoApplication.closePrivateTabs = { runtime.closeAllPrivateTabs() }
        lifecycleScope.launch {
            browserViewModel.tabs.collect { state ->
                if (state.activeTab.privateMode) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                }
                val count = state.tabs.count { it.privateMode }
                if (count == privateTabCount) return@collect
                val wasOpen = privateTabCount > 0
                privateTabCount = count
                if (count > 0) {
                    PrivateTabsNotification.show(this@MainActivity, count)
                } else if (wasOpen) {
                    PrivateTabsNotification.cancel(this@MainActivity)
                    // Waits for WebView to let go of the closed pages before deleting their data.
                    window.decorView.postDelayed({ PrivateProfile.erase(this@MainActivity) }, PRIVATE_ERASE_DELAY_MS)
                }
            }
        }
    }

    private fun openPrivateWindow() {
        if (!PrivateProfile.supported) {
            // This phone's WebView is too old for separate profiles, so private browsing uses its own window.
            startActivity(Intent(this, PrivateBrowserActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return
        }
        runtime.addTab(DinoPages.NEW_TAB, privateTab = true)
        askForNotificationsOnce()
    }

    private fun askForNotificationsOnce() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || PrivateTabsNotification.canShow(this)) return
        val preferences = getSharedPreferences("dino_private", MODE_PRIVATE)
        if (preferences.getBoolean("asked_notifications", false)) return
        preferences.edit().putBoolean("asked_notifications", true).apply()
        notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    private fun sharePage(title: String, url: String) {
        val allowed = NavigationPolicy.evaluate(url) is NavigationDecision.Allow && !DinoPages.isLocal(url)
        if (!allowed) {
            browserViewModel.message("This page cannot be shared")
            return
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_TEXT, url)
        }
        runCatching { startActivity(Intent.createChooser(intent, "Share page")) }
            .onFailure { browserViewModel.message("No share target is available") }
    }

    private fun copyLink(url: String) {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("Dino page", url))
        browserViewModel.message("Link copied")
    }
}

@Composable
private fun DinoApp(
    coordinator: MainCoordinatorViewModel,
    browserViewModel: BrowserViewModel,
    runtime: BrowserRuntime,
    permissions: SitePermissionController,
    contracts: SharedContractSnapshot,
    onOpenPrivate: () -> Unit,
    onShare: (String, String) -> Unit,
    onCopy: (String) -> Unit,
) {
    val settings by coordinator.settings.collectAsStateWithLifecycle()
    val onboarding by coordinator.onboarding.collectAsStateWithLifecycle()

    when (onboarding.state) {
        AwakeningState.GAME, AwakeningState.TRANSFORMATION -> OnboardingScreen(
            state = onboarding.state,
            reduceMotion = settings.reduceMotion,
            muteEffects = settings.muted,
            onFirstGameFrame = runtime::prewarm,
            onThresholdReached = coordinator::thresholdReached,
            onTransitionCompleted = coordinator::transitionCompleted,
            onTransitionFailed = coordinator::transitionFailed,
        )
        AwakeningState.BROWSER -> BrowserScreen(
            viewModel = browserViewModel,
            runtime = runtime,
            permissions = permissions,
            themeCatalog = contracts.themeCatalog,
            onBrowserPresented = coordinator::browserPresented,
            onOpenPrivate = onOpenPrivate,
            onReplayOnboarding = coordinator::replayOnboarding,
            onShare = onShare,
            onCopy = onCopy,
        )
    }
}

@Composable
private fun BootScreen() {
    Column(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text("DINO", style = MaterialTheme.typography.headlineLarge, color = MaterialTheme.colorScheme.primary)
        CircularProgressIndicator(Modifier.padding(top = 18.dp))
    }
}

private const val SPLASH_PLAYING = 0
private const val SPLASH_FADING = 1
private const val SPLASH_DONE = 2
private const val PRIVATE_ERASE_DELAY_MS = 1_000L
