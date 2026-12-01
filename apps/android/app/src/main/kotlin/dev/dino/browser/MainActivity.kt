package dev.dino.browser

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
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.dino.browser.browser.BrowserRuntime
import dev.dino.browser.browser.BrowserScreen
import dev.dino.browser.browser.BrowserViewModel
import dev.dino.browser.browser.DinoPages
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
            DinoTheme(contractSnapshot.themeCatalog.theme(settings.theme)) {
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
        if (::runtime.isInitialized) runtime.destroyAll()
        super.onDestroy()
    }

    private fun openPrivateWindow() {
        startActivity(Intent(this, PrivateBrowserActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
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
