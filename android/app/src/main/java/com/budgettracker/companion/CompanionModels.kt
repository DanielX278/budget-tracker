package com.budgettracker.companion

import android.content.Context
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale

data class PairingQrPayload(
    val vaultId: String,
    val mode: String, // "icloud" or "gdrive"
    val desktopLabel: String,
    val folderName: String,
) {
    companion object {
        fun parse(raw: String): PairingQrPayload? {
            val trimmed = raw.trim()
            val lower = trimmed.lowercase(Locale.ROOT)
            val isCustomScheme = lower.startsWith("budgettracker://pair")
            val isHttpCapture = (lower.startsWith("https://") || lower.startsWith("http://")) && lower.contains("capture.html")
            if (!isCustomScheme && !isHttpCapture) return null
            return try {
                val uri = Uri.parse(trimmed)
                val id = uri.getQueryParameter("id")?.trim().orEmpty()
                val mode = uri.getQueryParameter("mode")?.trim().orEmpty()
                if (id.isEmpty() || (mode != "icloud" && mode != "gdrive")) return null
                val name = uri.getQueryParameter("name")?.trim().orEmpty().ifEmpty { "My Computer" }
                val folder = uri.getQueryParameter("folder")?.trim().orEmpty().ifEmpty { "Budget Tracker" }
                PairingQrPayload(
                    vaultId = id,
                    mode = mode,
                    desktopLabel = name,
                    folderName = folder,
                )
            } catch (_: Exception) {
                null
            }
        }
    }
}

data class AccountSummary(
    val id: String,
    val name: String,
    val currency: String,
    val balance: Double?,
    val balanceInBase: Double?,
    val excludeFromProjection: Boolean,
)

data class SyncedVaultMeta(
    val updatedAt: String,
    val baseCurrency: String,
    val visibleTotalInBase: Double?,
    val accounts: List<AccountSummary>,
    val vaultId: String? = null,
    val desktopLabel: String? = null,
) {
    val visibleAccounts: List<AccountSummary>
        get() = accounts.filter { !it.excludeFromProjection }

    fun toJsonString(): String {
        val obj = JSONObject()
        obj.put("updatedAt", updatedAt)
        obj.put("baseCurrency", baseCurrency)
        if (!vaultId.isNullOrBlank()) obj.put("vaultId", vaultId)
        if (!desktopLabel.isNullOrBlank()) obj.put("desktopLabel", desktopLabel)
        if (visibleTotalInBase != null) obj.put("visibleTotalInBase", visibleTotalInBase)
        val arr = JSONArray()
        for (a in accounts) {
            val item = JSONObject()
            item.put("id", a.id)
            item.put("name", a.name)
            item.put("currency", a.currency)
            if (a.balance != null) item.put("balance", a.balance)
            if (a.balanceInBase != null) item.put("balanceInBase", a.balanceInBase)
            item.put("excludeFromProjection", a.excludeFromProjection)
            arr.put(item)
        }
        obj.put("accounts", arr)
        return obj.toString()
    }

    companion object {
        fun fromJsonString(raw: String): SyncedVaultMeta? {
            return try {
                val obj = JSONObject(raw)
                val baseCurrency = obj.optString("baseCurrency", "CHF").ifBlank { "CHF" }
                val updatedAt = obj.optString("updatedAt", "")
                val vaultId = obj.optString("vaultId", "").takeIf { it.isNotBlank() }
                val desktopLabel = obj.optString("desktopLabel", "").takeIf { it.isNotBlank() }
                val visibleTotal = if (obj.has("visibleTotalInBase") && !obj.isNull("visibleTotalInBase")) {
                    obj.optDouble("visibleTotalInBase")
                } else {
                    null
                }
                val accounts = mutableListOf<AccountSummary>()
                val arr = obj.optJSONArray("accounts")
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val a = arr.optJSONObject(i) ?: continue
                        val name = a.optString("name", "").trim()
                        if (name.isEmpty()) continue
                        accounts.add(
                            AccountSummary(
                                id = a.optString("id", name),
                                name = name,
                                currency = a.optString("currency", baseCurrency).ifBlank { baseCurrency },
                                balance = if (a.has("balance") && !a.isNull("balance")) a.optDouble("balance") else null,
                                balanceInBase = if (a.has("balanceInBase") && !a.isNull("balanceInBase")) a.optDouble("balanceInBase") else null,
                                excludeFromProjection = a.optBoolean("excludeFromProjection", false),
                            ),
                        )
                    }
                }
                SyncedVaultMeta(
                    updatedAt = updatedAt,
                    baseCurrency = baseCurrency,
                    visibleTotalInBase = visibleTotal,
                    accounts = accounts,
                    vaultId = vaultId,
                    desktopLabel = desktopLabel,
                )
            } catch (_: Exception) {
                null
            }
        }
    }
}

enum class CaptureKind(val wireName: String) {
    TEXT("text"),
    NOTIFICATION("notification"),
    IMAGE("image"),
    FILE("file"),
    AUDIO("audio");

    companion object {
        fun fromWire(value: String): CaptureKind =
            entries.firstOrNull { it.wireName == value } ?: TEXT
    }
}

enum class OutboxStatus(val wireName: String) {
    PENDING("pending"),
    SYNCED("synced"),
    FAILED("failed");

    companion object {
        fun fromWire(value: String): OutboxStatus =
            entries.firstOrNull { it.wireName == value } ?: PENDING
    }
}

data class OutboxItem(
    val id: String,
    val createdAt: String,
    val kind: CaptureKind,
    val accountHint: String?,
    val noteText: String?,
    val notificationJson: String?,
    val attachmentPath: String?,
    val attachmentMime: String?,
    val attachmentName: String?,
    val previewSummary: String,
    val status: OutboxStatus,
    val errorMessage: String?,
    val driveFileId: String?,
)

object CurrencyFormatter {
    fun format(amount: Double, currency: String): String {
        val nf = NumberFormat.getNumberInstance(Locale.getDefault()).apply {
            minimumFractionDigits = 2
            maximumFractionDigits = 2
        }
        return "${nf.format(amount)} $currency"
    }
}

object CompanionPrefs {
    private const val PREFS_NAME = "budget_companion_prefs"
    private const val KEY_ACCOUNT_EMAIL = "drive_account_email"
    private const val KEY_ROOT_FOLDER_ID = "drive_root_folder_id"
    private const val KEY_VAULT_FOLDER_ID = "drive_vault_folder_id"
    private const val KEY_INBOX_FOLDER_ID = "drive_inbox_folder_id"
    private const val KEY_META_JSON = "cached_vault_meta_json"
    private const val KEY_LAST_SYNC_MS = "last_sync_ms"
    private const val KEY_WATCHED_PACKAGES = "watched_notification_packages"
    private const val KEY_APP_ACCOUNT_MAP = "app_account_mapping_json"
    private const val KEY_WATCHED_INIT = "watched_packages_initialized"
    private const val KEY_PAIRED_VAULT_ID = "paired_vault_id"
    private const val KEY_PAIRED_DESKTOP_NAME = "paired_desktop_name"
    private const val KEY_ONBOARDING_DONE = "has_completed_onboarding"

    const val ACTION_SYNC_UPDATED = "com.budgettracker.companion.SYNC_UPDATED"

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun hasCompletedOnboarding(context: Context): Boolean =
        prefs(context).getBoolean(KEY_ONBOARDING_DONE, false)

    fun setOnboardingCompleted(context: Context, done: Boolean = true) {
        prefs(context).edit().putBoolean(KEY_ONBOARDING_DONE, done).apply()
    }

    fun getPairedVaultId(context: Context): String? =
        prefs(context).getString(KEY_PAIRED_VAULT_ID, null)?.takeIf { it.isNotBlank() }

    fun getPairedDesktopName(context: Context): String =
        prefs(context).getString(KEY_PAIRED_DESKTOP_NAME, null)?.takeIf { it.isNotBlank() }
            ?: getCachedMeta(context)?.desktopLabel
            ?: "your computer"

    fun setPairedVault(context: Context, vaultId: String?, desktopName: String?) {
        prefs(context).edit().apply {
            if (vaultId.isNullOrBlank()) remove(KEY_PAIRED_VAULT_ID) else putString(KEY_PAIRED_VAULT_ID, vaultId.trim())
            if (desktopName.isNullOrBlank()) remove(KEY_PAIRED_DESKTOP_NAME) else putString(KEY_PAIRED_DESKTOP_NAME, desktopName.trim())
            apply()
        }
    }

    fun disconnectComputer(context: Context) {
        prefs(context).edit().apply {
            remove(KEY_ACCOUNT_EMAIL)
            remove(KEY_PAIRED_VAULT_ID)
            remove(KEY_PAIRED_DESKTOP_NAME)
            remove(KEY_LAST_SYNC_MS)
            clearCachedFolderIds(this)
            apply()
        }
    }

    fun getDriveAccountEmail(context: Context): String? =
        prefs(context).getString(KEY_ACCOUNT_EMAIL, null)?.takeIf { it.isNotBlank() }

    fun setDriveAccountEmail(context: Context, email: String?) {
        prefs(context).edit().apply {
            if (email.isNullOrBlank()) {
                remove(KEY_ACCOUNT_EMAIL)
                clearCachedFolderIds(this)
            } else {
                putString(KEY_ACCOUNT_EMAIL, email.trim())
            }
            apply()
        }
    }

    private fun clearCachedFolderIds(editor: android.content.SharedPreferences.Editor) {
        editor.remove(KEY_ROOT_FOLDER_ID)
        editor.remove(KEY_VAULT_FOLDER_ID)
        editor.remove(KEY_INBOX_FOLDER_ID)
    }

    fun getCachedFolderIds(context: Context): Triple<String, String, String>? {
        val p = prefs(context)
        val root = p.getString(KEY_ROOT_FOLDER_ID, null) ?: return null
        val vault = p.getString(KEY_VAULT_FOLDER_ID, null) ?: return null
        val inbox = p.getString(KEY_INBOX_FOLDER_ID, null) ?: return null
        return Triple(root, vault, inbox)
    }

    fun saveCachedFolderIds(context: Context, rootId: String, vaultId: String, inboxId: String) {
        prefs(context).edit()
            .putString(KEY_ROOT_FOLDER_ID, rootId)
            .putString(KEY_VAULT_FOLDER_ID, vaultId)
            .putString(KEY_INBOX_FOLDER_ID, inboxId)
            .apply()
    }

    fun clearCachedFolderIds(context: Context) {
        prefs(context).edit().also { clearCachedFolderIds(it) }.apply()
    }

    fun getCachedMeta(context: Context): SyncedVaultMeta? {
        val raw = prefs(context).getString(KEY_META_JSON, null) ?: return null
        return SyncedVaultMeta.fromJsonString(raw)
    }

    fun saveCachedMeta(context: Context, meta: SyncedVaultMeta) {
        prefs(context).edit()
            .putString(KEY_META_JSON, meta.toJsonString())
            .putLong(KEY_LAST_SYNC_MS, System.currentTimeMillis())
            .apply()
    }

    fun getLastSyncMs(context: Context): Long =
        prefs(context).getLong(KEY_LAST_SYNC_MS, 0L)

    fun setLastSyncNow(context: Context) {
        prefs(context).edit().putLong(KEY_LAST_SYNC_MS, System.currentTimeMillis()).apply()
    }

    fun getWatchedPackages(context: Context): Set<String> {
        val p = prefs(context)
        if (!p.getBoolean(KEY_WATCHED_INIT, false)) {
            val defaults = NotificationFilter.DEFAULT_ENABLED_PACKAGES
            p.edit()
                .putStringSet(KEY_WATCHED_PACKAGES, defaults)
                .putBoolean(KEY_WATCHED_INIT, true)
                .apply()
            return defaults
        }
        return p.getStringSet(KEY_WATCHED_PACKAGES, emptySet())?.toSet() ?: emptySet()
    }

    fun setPackageWatched(context: Context, packageName: String, watched: Boolean) {
        val current = getWatchedPackages(context).toMutableSet()
        if (watched) current.add(packageName) else current.remove(packageName)
        prefs(context).edit()
            .putStringSet(KEY_WATCHED_PACKAGES, current)
            .putBoolean(KEY_WATCHED_INIT, true)
            .apply()
    }

    fun getAppAccountMap(context: Context): Map<String, String> {
        val raw = prefs(context).getString(KEY_APP_ACCOUNT_MAP, null) ?: return emptyMap()
        return try {
            val obj = JSONObject(raw)
            val result = mutableMapOf<String, String>()
            val keys = obj.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val value = obj.optString(key, "").trim()
                if (value.isNotEmpty()) result[key] = value
            }
            result
        } catch (_: Exception) {
            emptyMap()
        }
    }

    fun setAccountForPackage(context: Context, packageName: String, accountName: String?) {
        val map = getAppAccountMap(context).toMutableMap()
        if (accountName.isNullOrBlank()) {
            map.remove(packageName)
        } else {
            map[packageName] = accountName.trim()
        }
        val obj = JSONObject()
        for ((k, v) in map) obj.put(k, v)
        prefs(context).edit().putString(KEY_APP_ACCOUNT_MAP, obj.toString()).apply()
    }
}
