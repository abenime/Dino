package dev.dino.browser.browser

import android.Manifest
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.SystemClock
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import java.net.URI
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class SitePermissionPrompt(
    val operationId: Long,
    val origin: String,
    val capabilities: List<String>,
)

class SitePermissionController(
    private val activity: ComponentActivity,
    private val notify: (String) -> Unit,
) {
    private sealed interface Pending {
        val operationId: Long
        val owner: RequestOwnerToken
        val origin: String
        val createdAt: Long
        val isCurrent: () -> Boolean

        data class Media(
            override val operationId: Long,
            override val owner: RequestOwnerToken,
            val request: PermissionRequest,
            override val origin: String,
            override val createdAt: Long,
            override val isCurrent: () -> Boolean,
        ) : Pending

        data class Location(
            override val operationId: Long,
            override val owner: RequestOwnerToken,
            override val origin: String,
            val rawOrigin: String,
            val callback: GeolocationPermissions.Callback,
            override val createdAt: Long,
            override val isCurrent: () -> Boolean,
        ) : Pending
    }

    private val operationIds = AtomicLong(0)
    private var prompted: Pending? = null
    private var runtimePermissionInFlight: Pending? = null
    private val recentOrigins = LinkedHashMap<String, Long>(64, 0.75f, true)
    private val _prompt = MutableStateFlow<SitePermissionPrompt?>(null)
    val prompt: StateFlow<SitePermissionPrompt?> = _prompt.asStateFlow()

    private val permissionLauncher = activity.registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { result -> finishAfterRuntimePermission(result) }

    fun requestMedia(
        owner: RequestOwnerToken,
        request: PermissionRequest,
        isCurrent: () -> Boolean,
    ) {
        activity.runOnUiThread {
            val origin = canonicalOrigin(request.origin.toString())
            val known = request.resources.filter {
                it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE
            }
            if (origin == null || owner.origin != origin || known.isEmpty() || known.size != request.resources.size ||
                !isCurrent() || !acceptRequest(origin) || prompted != null || runtimePermissionInFlight != null
            ) {
                request.deny()
                return@runOnUiThread
            }
            val operation = Pending.Media(
                operationId = operationIds.incrementAndGet(),
                owner = owner,
                request = request,
                origin = origin,
                createdAt = SystemClock.elapsedRealtime(),
                isCurrent = isCurrent,
            )
            prompted = operation
            _prompt.value = SitePermissionPrompt(
                operationId = operation.operationId,
                origin = origin.take(256),
                capabilities = known.distinct().map {
                    if (it == PermissionRequest.RESOURCE_VIDEO_CAPTURE) "camera" else "microphone"
                },
            )
        }
    }

    fun requestLocation(
        owner: RequestOwnerToken,
        rawOrigin: String,
        callback: GeolocationPermissions.Callback,
        isCurrent: () -> Boolean,
    ) {
        activity.runOnUiThread {
            val origin = canonicalOrigin(rawOrigin)
            if (origin == null || owner.origin != origin || !isCurrent() || !acceptRequest(origin) ||
                prompted != null || runtimePermissionInFlight != null
            ) {
                callback.invoke(rawOrigin, false, false)
                return@runOnUiThread
            }
            val operation = Pending.Location(
                operationId = operationIds.incrementAndGet(),
                owner = owner,
                origin = origin,
                rawOrigin = rawOrigin,
                callback = callback,
                createdAt = SystemClock.elapsedRealtime(),
                isCurrent = isCurrent,
            )
            prompted = operation
            _prompt.value = SitePermissionPrompt(operation.operationId, origin.take(256), listOf("location"))
        }
    }

    fun cancelMedia(request: PermissionRequest) {
        val pending = prompted
        if (pending is Pending.Media && pending.request === request) {
            prompted = null
            _prompt.value = null
            deny(pending)
        }
        val inFlight = runtimePermissionInFlight
        if (inFlight is Pending.Media && inFlight.request === request) {
            runtimePermissionInFlight = null
            deny(inFlight)
        }
    }

    fun cancelLocation(owner: RequestOwnerToken) {
        val pending = prompted
        if (pending is Pending.Location && RequestPolicy.sameDocument(pending.owner, owner)) {
            prompted = null
            _prompt.value = null
            deny(pending)
        }
    }

    fun respond(operationId: Long, allow: Boolean) {
        val request = prompted?.takeIf { it.operationId == operationId } ?: return
        prompted = null
        _prompt.value = null
        if (!allow || !isValid(request)) {
            deny(request)
            if (allow) notify("Stale website permission request denied")
            return
        }
        if (hasRequiredPermissions(request)) {
            grant(request)
            return
        }
        runtimePermissionInFlight = request
        try {
            permissionLauncher.launch(androidPermissions(request).toTypedArray())
        } catch (_: RuntimeException) {
            runtimePermissionInFlight = null
            deny(request)
            notify("Website permission could not be requested")
        }
    }

    fun onHostPaused() {
        prompted?.let(::deny)
        prompted = null
        _prompt.value = null
    }

    fun invalidate() {
        prompted?.let(::deny)
        runtimePermissionInFlight?.let(::deny)
        prompted = null
        runtimePermissionInFlight = null
        _prompt.value = null
    }

    fun destroy() = invalidate()

    private fun acceptRequest(origin: String): Boolean {
        val now = SystemClock.elapsedRealtime()
        val previous = recentOrigins[origin]
        recentOrigins[origin] = now
        while (recentOrigins.size > 64) recentOrigins.remove(recentOrigins.keys.first())
        if (RequestPolicy.isRateLimited(previous, now)) {
            notify("Repeated website permission request denied")
            return false
        }
        return true
    }

    private fun finishAfterRuntimePermission(result: Map<String, Boolean>) {
        val request = runtimePermissionInFlight ?: return
        runtimePermissionInFlight = null
        val valid = isValid(request)
        val allGranted = valid && when (request) {
            is Pending.Location -> androidPermissions(request).any { permission ->
                result[permission] == true || ContextCompat.checkSelfPermission(activity, permission) == PackageManager.PERMISSION_GRANTED
            }
            is Pending.Media -> androidPermissions(request).all { permission ->
                result[permission] == true || ContextCompat.checkSelfPermission(activity, permission) == PackageManager.PERMISSION_GRANTED
            }
        }
        if (allGranted) grant(request) else deny(request)
        if (!valid) notify("Stale website permission request denied")
    }

    private fun isValid(request: Pending): Boolean = RequestPolicy.isFresh(
        createdAt = request.createdAt,
        now = SystemClock.elapsedRealtime(),
        stillCurrent = request.isCurrent(),
    )

    private fun hasRequiredPermissions(request: Pending): Boolean = when (request) {
        is Pending.Location -> androidPermissions(request).any {
            ContextCompat.checkSelfPermission(activity, it) == PackageManager.PERMISSION_GRANTED
        }
        is Pending.Media -> androidPermissions(request).all {
            ContextCompat.checkSelfPermission(activity, it) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun androidPermissions(request: Pending): List<String> = when (request) {
        is Pending.Location -> listOf(
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.ACCESS_FINE_LOCATION,
        )
        is Pending.Media -> buildList {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE in request.request.resources) add(Manifest.permission.CAMERA)
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE in request.request.resources) add(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun grant(request: Pending) {
        when (request) {
            is Pending.Location -> request.callback.invoke(request.rawOrigin, true, false)
            is Pending.Media -> request.request.grant(request.request.resources)
        }
    }

    private fun deny(request: Pending) {
        when (request) {
            is Pending.Location -> request.callback.invoke(request.rawOrigin, false, false)
            is Pending.Media -> request.request.deny()
        }
    }
}

class FileChooserController(private val activity: ComponentActivity) {
    private data class Pending(
        val operationId: Long,
        val owner: RequestOwnerToken,
        val callback: ValueCallback<Array<Uri>>,
        val isCurrent: () -> Boolean,
    )

    private val operationIds = AtomicLong(0)
    private var pending: Pending? = null
    private val launcher = activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val operation = pending ?: return@registerForActivityResult
        pending = null
        val selected = if (operation.isCurrent()) {
            WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
                ?.asSequence()
                ?.filter { it.scheme == "content" }
                ?.distinct()
                ?.take(MAX_SELECTED_FILES)
                ?.toList()
                ?.toTypedArray()
        } else null
        operation.callback.onReceiveValue(selected)
    }

    fun open(
        owner: RequestOwnerToken,
        params: WebChromeClient.FileChooserParams,
        result: ValueCallback<Array<Uri>>,
        requestIsCurrent: () -> Boolean,
    ): Boolean {
        if (!requestIsCurrent() || pending != null) {
            result.onReceiveValue(null)
            return false
        }
        val operation = Pending(operationIds.incrementAndGet(), owner, result, requestIsCurrent)
        pending = operation
        return try {
            launcher.launch(params.createIntent().apply { addCategory(Intent.CATEGORY_OPENABLE) })
            true
        } catch (_: ActivityNotFoundException) {
            pending = null
            operation.callback.onReceiveValue(null)
            false
        } catch (_: SecurityException) {
            pending = null
            operation.callback.onReceiveValue(null)
            false
        }
    }

    fun onHostPaused() = Unit

    fun invalidate() {
        val operation = pending
        pending = null
        operation?.callback?.onReceiveValue(null)
    }

    fun destroy() = invalidate()

    companion object {
        private const val MAX_SELECTED_FILES = 32
    }
}

data class DownloadSpec(
    val url: String,
    val userAgent: String?,
    val contentDisposition: String?,
    val mimeType: String?,
)

data class DownloadPrompt(val operationId: Long, val filename: String, val host: String)

class DownloadController(
    private val activity: ComponentActivity,
    private val notify: (String) -> Unit,
) {
    private data class PendingDownload(
        val operationId: Long,
        val owner: RequestOwnerToken,
        val spec: DownloadSpec,
        val filename: String,
        val createdAt: Long,
        val isCurrent: () -> Boolean,
    )

    private val operationIds = AtomicLong(0)
    private var prompted: PendingDownload? = null
    private var permissionInFlight: PendingDownload? = null
    private var lastPromptAt = 0L
    private val _prompt = MutableStateFlow<DownloadPrompt?>(null)
    val prompt: StateFlow<DownloadPrompt?> = _prompt.asStateFlow()

    private val permissionLauncher = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val request = permissionInFlight ?: return@registerForActivityResult
        permissionInFlight = null
        if (granted && isValid(request)) enqueueNow(request)
        else notify(if (granted) "Stale download request cancelled" else "Download permission denied")
    }

    fun enqueue(owner: RequestOwnerToken, spec: DownloadSpec, isCurrent: () -> Boolean) {
        val decision = NavigationPolicy.evaluate(spec.url)
        val uri = runCatching { spec.url.toUri() }.getOrNull()
        if (uri == null || decision !is NavigationDecision.Allow || uri.scheme !in setOf("http", "https") || uri.host.isNullOrBlank()) {
            notify("Unsupported or unsafe download address")
            return
        }
        if (!isCurrent() || prompted != null || permissionInFlight != null) {
            notify("Another or stale download request was blocked")
            return
        }
        val now = SystemClock.elapsedRealtime()
        if (RequestPolicy.isRateLimited(lastPromptAt.takeIf { it > 0L }, now)) {
            notify("Repeated download request blocked")
            return
        }
        lastPromptAt = now
        val request = PendingDownload(
            operationId = operationIds.incrementAndGet(),
            owner = owner,
            spec = spec.copy(url = decision.url),
            filename = safeFilename(spec),
            createdAt = now,
            isCurrent = isCurrent,
        )
        prompted = request
        val host = canonicalHost(uri.host).orEmpty().take(253)
        _prompt.value = DownloadPrompt(request.operationId, request.filename, host)
    }

    fun respond(operationId: Long, allow: Boolean) {
        val request = prompted?.takeIf { it.operationId == operationId } ?: return
        prompted = null
        _prompt.value = null
        if (!allow) {
            notify("Download cancelled")
            return
        }
        if (!isValid(request)) {
            notify("Stale download request cancelled")
            return
        }
        if (Build.VERSION.SDK_INT == Build.VERSION_CODES.P &&
            ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED
        ) {
            permissionInFlight = request
            try {
                permissionLauncher.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            } catch (_: RuntimeException) {
                permissionInFlight = null
                notify("Download permission could not be requested")
            }
        } else {
            enqueueNow(request)
        }
    }

    fun onHostPaused() {
        prompted = null
        _prompt.value = null
    }

    fun invalidate() {
        prompted = null
        permissionInFlight = null
        _prompt.value = null
    }

    fun destroy() = invalidate()

    private fun isValid(request: PendingDownload): Boolean = RequestPolicy.isFresh(
        createdAt = request.createdAt,
        now = SystemClock.elapsedRealtime(),
        stillCurrent = request.isCurrent(),
    )

    private fun safeFilename(spec: DownloadSpec): String =
        URLUtil.guessFileName(
            spec.url.take(MAX_URL_LENGTH),
            spec.contentDisposition?.take(1_024),
            spec.mimeType?.take(128),
        ).replace(Regex("[\\p{Cntrl}/\\\\]"), "_").trim().take(120).ifBlank { "download" }

    private fun enqueueNow(pending: PendingDownload) {
        if (!isValid(pending)) {
            notify("Stale download request cancelled")
            return
        }
        val spec = pending.spec
        try {
            val request = DownloadManager.Request(spec.url.toUri())
                .setTitle(pending.filename)
                .setMimeType(spec.mimeType?.take(128))
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setAllowedOverMetered(true)
                .setAllowedOverRoaming(false)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, pending.filename)
            spec.userAgent?.take(512)?.takeIf { it.isNotBlank() }?.let { request.addRequestHeader("User-Agent", it) }
            CookieManager.getInstance().getCookie(spec.url)?.takeIf { it.isNotBlank() }
                ?.let { request.addRequestHeader("Cookie", it.take(4_096)) }
            val manager = activity.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            manager.enqueue(request)
            notify("Downloading ${pending.filename}")
        } catch (_: SecurityException) {
            notify("Download could not be started")
        } catch (_: IllegalArgumentException) {
            notify("Invalid download")
        }
    }
}

internal fun canonicalOrigin(rawUrl: String): String? {
    val parsed = runCatching { URI(rawUrl) }.getOrNull() ?: return null
    val scheme = parsed.scheme?.lowercase() ?: return null
    val url = runCatching { parsed.toURL() }.getOrNull() ?: return null
    val host = canonicalHost(url.host.removePrefix("[").removeSuffix("]")) ?: return null
    val localHttp = scheme == "http" && (host == "localhost" || host == "127.0.0.1" || host == "::1")
    if (scheme != "https" && !localHttp) return null
    val defaultPort = if (scheme == "https") 443 else 80
    val port = if (url.port == -1) defaultPort else url.port
    if (port !in 1..65_535) return null
    val renderedHost = if (':' in host) "[$host]" else host
    return "$scheme://$renderedHost:$port"
}
