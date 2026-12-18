package com.budgettracker.companion

import android.app.Notification
import android.content.Intent
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.time.Instant

/**
 * Passively captures Google Wallet and enabled banking app payment notifications
 * in the background, filters out OTP/promo noise, queues to local SQLite outbox,
 * and triggers DriveSyncWorker immediately.
 */
class ExpenseNotificationService : NotificationListenerService() {

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        val pkg = sbn.packageName ?: return
        if (pkg == applicationContext.packageName) return

        val notification = sbn.notification ?: return
        if ((notification.flags and Notification.FLAG_ONGOING_EVENT) != 0) return
        if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return

        val watched = CompanionPrefs.getWatchedPackages(applicationContext)
        if (pkg !in watched) return

        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim().orEmpty()

        if (!NotificationFilter.shouldCapture(pkg, title, text, bigText)) {
            return
        }

        val appLabel = resolveAppLabel(pkg)
        val mappedAccount = CompanionPrefs.getAppAccountMap(applicationContext)[pkg]
        val postedIso = if (sbn.postTime > 0) {
            Instant.ofEpochMilli(sbn.postTime).toString()
        } else {
            Instant.now().toString()
        }

        val payload = JSONObject().apply {
            put("source_os", "android")
            put("app", appLabel)
            put("title", title)
            put("notification", text)
            if (bigText.isNotEmpty()) put("big_text", bigText)
            if (!mappedAccount.isNullOrBlank()) put("card", mappedAccount)
            put("date", postedIso)
        }

        val preview = buildString {
            append(appLabel)
            val snippet = bigText.ifBlank { text }.ifBlank { title }
            if (snippet.isNotBlank()) {
                append(" · ")
                append(snippet.take(90))
            }
        }

        OutboxDb.get(applicationContext).enqueue(
            kind = CaptureKind.NOTIFICATION,
            previewSummary = preview,
            accountHint = mappedAccount,
            notificationJson = payload.toString(),
            createdAt = postedIso,
        )

        val broadcast = Intent(CompanionPrefs.ACTION_SYNC_UPDATED).setPackage(applicationContext.packageName)
        applicationContext.sendBroadcast(broadcast)
        DriveSyncWorker.enqueueNow(applicationContext)
    }

    private fun resolveAppLabel(packageName: String): String {
        if (packageName == NotificationFilter.GOOGLE_WALLET_PACKAGE) return "Google Wallet"
        return try {
            val appInfo = packageManager.getApplicationInfo(packageName, 0)
            packageManager.getApplicationLabel(appInfo).toString().ifBlank { packageName }
        } catch (_: Exception) {
            packageName
        }
    }
}
