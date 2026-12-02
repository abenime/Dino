package dev.dino.browser

import android.app.Application
import android.webkit.CookieManager
import android.webkit.WebStorage
import android.webkit.WebView
import dev.dino.browser.browser.PrivateTabsNotification
import dev.dino.browser.contracts.BundledSharedContracts
import dev.dino.browser.data.BrowserDatabase
import dev.dino.browser.data.BrowsingRepository
import dev.dino.browser.data.SettingsRepository
import java.io.File
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

class DinoApplication : Application() {
    val isPrivateProcess: Boolean
        get() = Application.getProcessName().endsWith(":private")

    val sharedContracts: BundledSharedContracts by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        BundledSharedContracts(this)
    }

    val container: MainContainer by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        check(!isPrivateProcess) { "Persistent data is unavailable in the private process" }
        MainContainer(this)
    }

    val privateProfileSession: PrivateProfileSession by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        check(isPrivateProcess) { "Private profile cleanup is available only in the private process" }
        PrivateProfileSession(this)
    }

    /** Set while the browser is open, so the notification button can close its private tabs. */
    var closePrivateTabs: (() -> Unit)? = null

    override fun onCreate() {
        super.onCreate()
        // A new main process has no private tabs, so an old notification is out of date.
        if (!isPrivateProcess) PrivateTabsNotification.cancel(this)
        if (isPrivateProcess) WebView.setDataDirectorySuffix("private")
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
    }
}

class MainContainer(application: Application) {
    val settings: SettingsRepository by lazy { SettingsRepository(application) }
    val database: BrowserDatabase by lazy { BrowserDatabase.create(application) }
    val browsing: BrowsingRepository by lazy { BrowsingRepository { database } }
}

class PrivateProfileSession internal constructor(private val application: Application) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val marker = File(application.noBackupFilesDir, CLEANUP_MARKER_NAME)
    val recoveredUncleanSession: Boolean = marker.exists()
    private val preparation = scope.async(start = kotlinx.coroutines.CoroutineStart.LAZY) {
        clearProfile()
        withContext(Dispatchers.IO) {
            marker.parentFile?.mkdirs()
            val temporary = File(marker.parentFile, "${marker.name}.tmp")
            temporary.writeText("private-profile-cleanup-required\n")
            if (!temporary.renameTo(marker)) {
                marker.writeText("private-profile-cleanup-required\n")
                temporary.delete()
            }
        }
    }

    suspend fun awaitPrepared() {
        preparation.await()
    }

    fun requestCleanup() {
        scope.launch {
            runCatching { preparation.await() }
            clearProfile()
            withContext(Dispatchers.IO) { marker.delete() }
        }
    }

    private suspend fun clearProfile() {
        WebStorage.getInstance().deleteAllData()
        runCatching {
            WebView(application).apply {
                stopLoading()
                clearHistory()
                clearFormData()
                clearCache(true)
                removeAllViews()
                destroy()
            }
        }
        val completed = CompletableDeferred<Unit>()
        CookieManager.getInstance().removeAllCookies { completed.complete(Unit) }
        withTimeoutOrNull(5_000L) { completed.await() }
        CookieManager.getInstance().flush()
    }

    companion object {
        const val CLEANUP_MARKER_NAME = "private-profile-cleanup-required.marker"
    }
}
