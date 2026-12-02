package dev.dino.browser.browser

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import dev.dino.browser.DinoApplication
import dev.dino.browser.MainActivity
import dev.dino.browser.R

/** The "Private tabs are open" notification, with a button that closes them all. */
object PrivateTabsNotification {
    private const val CHANNEL = "private_tabs"
    private const val ID = 7

    fun canShow(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    fun show(context: Context, count: Int) {
        if (!canShow(context)) return
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL, "Private tabs", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Shows while private tabs are open, so you can close them all at once"
                setShowBadge(false)
            },
        )
        val open = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val closeAll = PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, ClosePrivateTabsReceiver::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_private)
            .setContentTitle(if (count == 1) "1 private tab open" else "$count private tabs open")
            .setContentText("Tap Close all to end your private session")
            .setContentIntent(open)
            .addAction(R.drawable.ic_stat_private, "Close all private tabs", closeAll)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .build()
        val allowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (!allowed) return
        // The permission can still be taken away at any moment.
        try {
            NotificationManagerCompat.from(context).notify(ID, notification)
        } catch (_: SecurityException) {
        }
    }

    fun cancel(context: Context) {
        NotificationManagerCompat.from(context).cancel(ID)
    }
}

/** Runs the "Close all private tabs" button. If Dino is no longer open, its private tabs are already gone. */
class ClosePrivateTabsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val closer = (context.applicationContext as? DinoApplication)?.closePrivateTabs
        if (closer != null) closer() else PrivateTabsNotification.cancel(context)
    }
}
