package dev.dino.browser.contracts

import android.content.Context
import dev.dino.browser.R
import dev.dino.browser.browser.TrackerMatcher
import java.io.InputStream
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

class BundledSharedContracts(context: Context) {
    private val applicationContext = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val _snapshot = MutableStateFlow(SharedContractFallbacks.snapshot)
    val snapshot: StateFlow<SharedContractSnapshot> = _snapshot.asStateFlow()
    private val matcher = AtomicReference(TrackerMatcher.fromPolicy(SharedContractFallbacks.trackerPolicy))

    init {
        scope.launch { loadBundledResources() }
    }

    fun currentTrackerMatcher(): TrackerMatcher = matcher.get()

    private fun loadBundledResources() {
        val themes = loadResource(
            resourceId = R.raw.shared_themes,
            byteLimit = MAX_THEME_CONTRACT_BYTES,
            fallback = SharedContractFallbacks.themeCatalog,
            decode = SharedContractDecoder::loadThemes,
        )
        val trackers = loadResource(
            resourceId = R.raw.shared_starter_trackers,
            byteLimit = MAX_TRACKER_CONTRACT_BYTES,
            fallback = SharedContractFallbacks.trackerPolicy,
            decode = SharedContractDecoder::loadTrackers,
        )
        val diagnostics = buildSet {
            if (themes is ContractLoadResult.Fallback) add(themes.issue)
            if (trackers is ContractLoadResult.Fallback) add(trackers.issue)
        }
        val next = SharedContractSnapshot(
            themeCatalog = themes.value,
            trackerPolicy = trackers.value,
            diagnostics = diagnostics,
        )
        matcher.set(TrackerMatcher.fromPolicy(next.trackerPolicy))
        _snapshot.value = next
    }

    private fun <T> loadResource(
        resourceId: Int,
        byteLimit: Int,
        fallback: T,
        decode: (ByteArray) -> ContractLoadResult<T>,
    ): ContractLoadResult<T> {
        return try {
            val bytes = applicationContext.resources.openRawResource(resourceId).use { it.readAtMost(byteLimit) }
            decode(bytes)
        } catch (_: ResourceTooLargeException) {
            ContractLoadResult.Fallback(fallback, ContractIssue.TOO_LARGE)
        } catch (_: Exception) {
            ContractLoadResult.Fallback(fallback, ContractIssue.RESOURCE_UNAVAILABLE)
        }
    }
}

private class ResourceTooLargeException : IllegalArgumentException()

private fun InputStream.readAtMost(limit: Int): ByteArray {
    val output = java.io.ByteArrayOutputStream(minOf(limit, 8 * 1024))
    val buffer = ByteArray(4 * 1024)
    var total = 0
    while (true) {
        val read = read(buffer)
        if (read < 0) break
        total += read
        if (total > limit) throw ResourceTooLargeException()
        output.write(buffer, 0, read)
    }
    return output.toByteArray()
}
