package dev.dino.browser.browser

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.WebView
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * Private tabs use their own WebView profile, with separate cookies, storage, and cache.
 * Closing the last private tab deletes the profile. Phones whose WebView is too old for
 * profiles use the separate private window instead.
 */
object PrivateProfile {
    private const val NAME = "dino-private"
    private const val PREFERENCES = "dino_private"
    private const val KEY_NEEDS_ERASE = "needs_erase"

    val supported: Boolean get() = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)

    /** Must run before the WebView loads anything. */
    @SuppressLint("ApplySharedPref")
    fun attach(context: Context, webView: WebView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) error("WebView profiles are not supported")
        // Written straight away, so a crash before the private tabs are closed still erases them later.
        context.preferences().edit().putBoolean(KEY_NEEDS_ERASE, true).commit()
        ProfileStore.getInstance().getOrCreateProfile(NAME)
        WebViewCompat.setProfile(webView, NAME)
    }

    /**
     * Deletes everything private tabs stored. Call it only after their WebViews are destroyed.
     * If WebView still holds the profile, its cookies and storage are cleared now and the
     * profile is deleted on the next launch.
     */
    fun erase(context: Context) {
        val preferences = context.preferences()
        if (!preferences.getBoolean(KEY_NEEDS_ERASE, false)) return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) return
        val store = ProfileStore.getInstance()
        val deleted = runCatching { store.deleteProfile(NAME) }.isSuccess
        if (deleted) {
            preferences.edit().remove(KEY_NEEDS_ERASE).apply()
        } else {
            store.getProfile(NAME)?.let { profile ->
                profile.cookieManager.removeAllCookies(null)
                profile.cookieManager.flush()
                profile.webStorage.deleteAllData()
            }
        }
    }

    private fun Context.preferences() = applicationContext.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
}
