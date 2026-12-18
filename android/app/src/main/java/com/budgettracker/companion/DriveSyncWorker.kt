package com.budgettracker.companion

import android.content.Context
import android.content.Intent
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * Reliable Doze-safe background worker that flushes pending outbox captures
 * to Google Drive `Budget Tracker/inbox/` and refreshes `vault/meta.json`.
 */
class DriveSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : Worker(appContext, params) {

    override fun doWork(): Result {
        if (CompanionPrefs.getDriveAccountEmail(applicationContext) == null) {
            notifyUi()
            return Result.success()
        }

        val db = OutboxDb.get(applicationContext)
        val pending = db.listPendingAndFailed()
        var hadTransientError = false

        val activeVaultId = CompanionPrefs.getPairedVaultId(applicationContext)
            ?: CompanionPrefs.getCachedMeta(applicationContext)?.vaultId

        for (item in pending) {
            try {
                val stamp = item.createdAt.replace(Regex("[:.]"), "-").take(19)
                val shortId = item.id.takeLast(6)
                val filename = "capture_${stamp}_${shortId}.json"
                val envelopeJson = OutboxDb.buildEnvelopeJson(item, activeVaultId)
                val driveFileId = DriveClient.uploadCaptureJson(applicationContext, filename, envelopeJson)
                db.markSynced(item.id, driveFileId)
            } catch (authErr: DriveClient.AuthRequiredException) {
                db.markFailed(item.id, "Sign in again in Settings to sync.")
                notifyUi()
                return Result.failure()
            } catch (_: Exception) {
                db.markFailed(item.id, "Couldn't send right now — tap Retry.")
                hadTransientError = true
            }
        }

        try {
            DriveClient.fetchVaultMeta(applicationContext)
            CompanionPrefs.setLastSyncNow(applicationContext)
        } catch (_: Exception) {
            // Keep cached meta on network blip
        }

        notifyUi()
        return if (hadTransientError) Result.retry() else Result.success()
    }

    private fun notifyUi() {
        val intent = Intent(CompanionPrefs.ACTION_SYNC_UPDATED).setPackage(applicationContext.packageName)
        applicationContext.sendBroadcast(intent)
    }

    companion object {
        private const val UNIQUE_WORK_NAME = "budget_tracker_drive_sync"

        fun enqueueNow(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val req = OneTimeWorkRequestBuilder<DriveSyncWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context.applicationContext)
                .enqueueUniqueWork(UNIQUE_WORK_NAME, ExistingWorkPolicy.REPLACE, req)
        }
    }
}
