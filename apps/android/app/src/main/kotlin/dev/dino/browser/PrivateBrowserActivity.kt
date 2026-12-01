package dev.dino.browser

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import dev.dino.browser.browser.BrowserRuntime
import dev.dino.browser.browser.BrowserScreen
import dev.dino.browser.browser.BrowserViewModel
import dev.dino.browser.browser.DinoPages
import dev.dino.browser.browser.DownloadController
import dev.dino.browser.browser.FileChooserController
import dev.dino.browser.browser.NavigationDecision
import dev.dino.browser.browser.NavigationPolicy
import dev.dino.browser.browser.SitePermissionController
import dev.dino.browser.ui.theme.DinoTheme
import kotlinx.coroutines.launch

class PrivateBrowserActivity : ComponentActivity() {
    private val browserViewModel: BrowserViewModel by viewModels {
        BrowserViewModel.Factory(null, null, privateMode = true)
    }

    private lateinit var permissions: SitePermissionController
    private lateinit var fileChooser: FileChooserController
    private lateinit var downloads: DownloadController
    private lateinit var runtime: BrowserRuntime
    private val profileReady = mutableStateOf(false)
    private val preparationFailed = mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val dinoApplication = application as DinoApplication
        check(dinoApplication.isPrivateProcess)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        enableEdgeToEdge()

        val contracts = dinoApplication.sharedContracts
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

        setContent {
            val snapshot by contracts.snapshot.collectAsStateWithLifecycle()
            DinoTheme(snapshot.themeCatalog.theme(snapshot.themeCatalog.defaultThemeId)) {
                when {
                    profileReady.value -> BrowserScreen(
                        viewModel = browserViewModel,
                        runtime = runtime,
                        permissions = permissions,
                        themeCatalog = snapshot.themeCatalog,
                        onBrowserPresented = {},
                        onOpenPrivate = {},
                        onReplayOnboarding = {},
                        onShare = ::sharePage,
                        onCopy = ::copyLink,
                    )
                    preparationFailed.value -> PrivatePreparationFailure()
                    else -> PrivatePreparationScreen()
                }
            }
        }

        lifecycleScope.launch {
            runCatching { dinoApplication.privateProfileSession.awaitPrepared() }
                .onSuccess { if (!isFinishing && !isDestroyed) profileReady.value = true }
                .onFailure { preparationFailed.value = true }
        }
    }

    override fun onResume() {
        super.onResume()
        if (::runtime.isInitialized) runtime.onResume()
    }

    override fun onPause() {
        if (::runtime.isInitialized) runtime.onPause()
        super.onPause()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (::runtime.isInitialized) runtime.onTrimMemory(level)
    }

    override fun onDestroy() {
        if (::runtime.isInitialized) runtime.destroyAll(clearPrivateData = isFinishing)
        if (isFinishing) (application as DinoApplication).privateProfileSession.requestCleanup()
        super.onDestroy()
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
        clipboard.setPrimaryClip(ClipData.newPlainText("Dino private page", url))
        browserViewModel.message("Link copied")
    }
}

@Composable
private fun PrivatePreparationScreen() {
    Column(
        Modifier.fillMaxSize(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text("Preparing private browsing", style = MaterialTheme.typography.titleLarge)
        CircularProgressIndicator()
    }
}

@Composable
private fun PrivatePreparationFailure() {
    Column(
        Modifier.fillMaxSize(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text("Private browsing could not be prepared safely", style = MaterialTheme.typography.titleLarge)
        Text("Close this window and try again.", style = MaterialTheme.typography.bodyMedium)
    }
}
