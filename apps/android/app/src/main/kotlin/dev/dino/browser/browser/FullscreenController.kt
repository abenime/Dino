package dev.dino.browser.browser

import android.graphics.Color
import android.view.View
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/** Shows a page's full screen video above everything else. Back closes it. */
class FullscreenController(private val activity: ComponentActivity) {
    private var container: FrameLayout? = null
    private var callback: WebChromeClient.CustomViewCallback? = null
    private val back = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = exit()
    }

    fun enter(view: View, onHidden: WebChromeClient.CustomViewCallback) {
        if (container != null) {
            onHidden.onCustomViewHidden()
            return
        }
        val size = ViewGroup.LayoutParams.MATCH_PARENT
        val frame = FrameLayout(activity).apply {
            setBackgroundColor(Color.BLACK)
            keepScreenOn = true
            addView(view, FrameLayout.LayoutParams(size, size))
        }
        (activity.window.decorView as ViewGroup).addView(frame, ViewGroup.LayoutParams(size, size))
        container = frame
        callback = onHidden
        insets().apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
        // Added each time, so it runs before every other back action.
        back.remove()
        back.isEnabled = true
        activity.onBackPressedDispatcher.addCallback(back)
    }

    fun exit() {
        val frame = container ?: return
        val hidden = callback
        container = null
        callback = null
        back.isEnabled = false
        back.remove()
        frame.removeAllViews()
        (frame.parent as? ViewGroup)?.removeView(frame)
        insets().show(WindowInsetsCompat.Type.systemBars())
        hidden?.onCustomViewHidden()
    }

    private fun insets() = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
}
