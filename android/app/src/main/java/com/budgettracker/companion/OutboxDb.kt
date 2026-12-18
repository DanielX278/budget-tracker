package com.budgettracker.companion

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.util.UUID

class OutboxDb private constructor(context: Context) :
    SQLiteOpenHelper(context.applicationContext, DB_NAME, null, DB_VERSION) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE $TABLE_OUTBOX (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                kind TEXT NOT NULL,
                account_hint TEXT,
                note_text TEXT,
                notification_json TEXT,
                attachment_path TEXT,
                attachment_mime TEXT,
                attachment_name TEXT,
                preview_summary TEXT NOT NULL,
                status TEXT NOT NULL,
                error_message TEXT,
                drive_file_id TEXT
            )
            """.trimIndent(),
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Initial schema version 1
    }

    fun enqueue(
        kind: CaptureKind,
        previewSummary: String,
        accountHint: String? = null,
        noteText: String? = null,
        notificationJson: String? = null,
        attachmentPath: String? = null,
        attachmentMime: String? = null,
        attachmentName: String? = null,
        createdAt: String = Instant.now().toString(),
    ): OutboxItem {
        val item = OutboxItem(
            id = "and_${UUID.randomUUID()}",
            createdAt = createdAt,
            kind = kind,
            accountHint = accountHint?.trim()?.takeIf { it.isNotEmpty() },
            noteText = noteText?.trim()?.takeIf { it.isNotEmpty() },
            notificationJson = notificationJson,
            attachmentPath = attachmentPath,
            attachmentMime = attachmentMime,
            attachmentName = attachmentName,
            previewSummary = previewSummary.trim().ifEmpty { kind.wireName },
            status = OutboxStatus.PENDING,
            errorMessage = null,
            driveFileId = null,
        )
        val cv = ContentValues().apply {
            put("id", item.id)
            put("created_at", item.createdAt)
            put("kind", item.kind.wireName)
            put("account_hint", item.accountHint)
            put("note_text", item.noteText)
            put("notification_json", item.notificationJson)
            put("attachment_path", item.attachmentPath)
            put("attachment_mime", item.attachmentMime)
            put("attachment_name", item.attachmentName)
            put("preview_summary", item.previewSummary)
            put("status", item.status.wireName)
            put("error_message", item.errorMessage)
            put("drive_file_id", item.driveFileId)
        }
        writableDatabase.insertOrThrow(TABLE_OUTBOX, null, cv)
        return item
    }

    fun listRecent(limit: Int = 50): List<OutboxItem> {
        val items = mutableListOf<OutboxItem>()
        readableDatabase.query(
            TABLE_OUTBOX,
            null,
            null,
            null,
            null,
            null,
            "created_at DESC",
            limit.toString(),
        ).use { c ->
            while (c.moveToNext()) {
                items.add(cursorToItem(c))
            }
        }
        return items
    }

    fun listPendingAndFailed(): List<OutboxItem> {
        val items = mutableListOf<OutboxItem>()
        readableDatabase.query(
            TABLE_OUTBOX,
            null,
            "status IN (?, ?)",
            arrayOf(OutboxStatus.PENDING.wireName, OutboxStatus.FAILED.wireName),
            null,
            null,
            "created_at ASC",
        ).use { c ->
            while (c.moveToNext()) {
                items.add(cursorToItem(c))
            }
        }
        return items
    }

    fun markSynced(id: String, driveFileId: String) {
        val existingPath = getAttachmentPath(id)
        val cv = ContentValues().apply {
            put("status", OutboxStatus.SYNCED.wireName)
            put("drive_file_id", driveFileId)
            putNull("error_message")
            putNull("attachment_path")
        }
        writableDatabase.update(TABLE_OUTBOX, cv, "id = ?", arrayOf(id))
        if (!existingPath.isNullOrBlank()) {
            try {
                File(existingPath).delete()
            } catch (_: Exception) {
                // ignore
            }
        }
    }

    fun markFailed(id: String, reason: String) {
        val cv = ContentValues().apply {
            put("status", OutboxStatus.FAILED.wireName)
            put("error_message", reason.take(240))
        }
        writableDatabase.update(TABLE_OUTBOX, cv, "id = ?", arrayOf(id))
    }

    fun resetToPending(id: String) {
        val cv = ContentValues().apply {
            put("status", OutboxStatus.PENDING.wireName)
            putNull("error_message")
        }
        writableDatabase.update(TABLE_OUTBOX, cv, "id = ?", arrayOf(id))
    }

    fun delete(id: String) {
        val existingPath = getAttachmentPath(id)
        writableDatabase.delete(TABLE_OUTBOX, "id = ?", arrayOf(id))
        if (!existingPath.isNullOrBlank()) {
            try {
                File(existingPath).delete()
            } catch (_: Exception) {
                // ignore
            }
        }
    }

    fun clearSynced() {
        writableDatabase.delete(TABLE_OUTBOX, "status = ?", arrayOf(OutboxStatus.SYNCED.wireName))
    }

    private fun getAttachmentPath(id: String): String? {
        readableDatabase.query(
            TABLE_OUTBOX,
            arrayOf("attachment_path"),
            "id = ?",
            arrayOf(id),
            null,
            null,
            null,
        ).use { c ->
            return if (c.moveToFirst()) c.getString(0) else null
        }
    }

    private fun cursorToItem(c: android.database.Cursor): OutboxItem {
        return OutboxItem(
            id = c.getString(c.getColumnIndexOrThrow("id")),
            createdAt = c.getString(c.getColumnIndexOrThrow("created_at")),
            kind = CaptureKind.fromWire(c.getString(c.getColumnIndexOrThrow("kind"))),
            accountHint = c.getString(c.getColumnIndexOrThrow("account_hint")),
            noteText = c.getString(c.getColumnIndexOrThrow("note_text")),
            notificationJson = c.getString(c.getColumnIndexOrThrow("notification_json")),
            attachmentPath = c.getString(c.getColumnIndexOrThrow("attachment_path")),
            attachmentMime = c.getString(c.getColumnIndexOrThrow("attachment_mime")),
            attachmentName = c.getString(c.getColumnIndexOrThrow("attachment_name")),
            previewSummary = c.getString(c.getColumnIndexOrThrow("preview_summary")),
            status = OutboxStatus.fromWire(c.getString(c.getColumnIndexOrThrow("status"))),
            errorMessage = c.getString(c.getColumnIndexOrThrow("error_message")),
            driveFileId = c.getString(c.getColumnIndexOrThrow("drive_file_id")),
        )
    }

    companion object {
        private const val DB_NAME = "companion_outbox.db"
        private const val DB_VERSION = 1
        private const val TABLE_OUTBOX = "outbox"

        @Volatile
        private var instance: OutboxDb? = null

        fun get(context: Context): OutboxDb =
            instance ?: synchronized(this) {
                instance ?: OutboxDb(context).also { instance = it }
            }

        /**
         * Serializes an OutboxItem into the `capture_envelope: 1` JSON format
         * consumed directly by Desktop `resolveCompanionEnvelope()`.
         */
        fun buildEnvelopeJson(item: OutboxItem, vaultId: String? = null): String {
            val env = JSONObject()
            env.put("capture_envelope", 1)
            env.put("id", item.id)
            if (!vaultId.isNullOrBlank()) {
                env.put("vaultId", vaultId)
            }
            env.put("createdAt", item.createdAt)
            env.put("kind", item.kind.wireName)
            if (!item.accountHint.isNullOrBlank()) {
                env.put("accountHint", item.accountHint)
            }
            if (!item.noteText.isNullOrBlank()) {
                env.put("noteText", item.noteText)
            }
            when (item.kind) {
                CaptureKind.TEXT -> {
                    env.put("text", item.noteText ?: item.previewSummary)
                }
                CaptureKind.NOTIFICATION -> {
                    if (!item.notificationJson.isNullOrBlank()) {
                        env.put("notification", JSONObject(item.notificationJson))
                    }
                }
                CaptureKind.IMAGE -> {
                    val file = item.attachmentPath?.let { File(it) }
                    if (file != null && file.exists()) {
                        env.put("imageBase64", MediaUtils.fileToBase64(file))
                        env.put("imageMimeType", item.attachmentMime ?: "image/jpeg")
                    }
                }
                CaptureKind.FILE, CaptureKind.AUDIO -> {
                    val file = item.attachmentPath?.let { File(it) }
                    if (file != null && file.exists()) {
                        env.put("fileBase64", MediaUtils.fileToBase64(file))
                        env.put(
                            "fileMimeType",
                            item.attachmentMime ?: if (item.kind == CaptureKind.AUDIO) "audio/mp4" else "application/pdf",
                        )
                        if (!item.attachmentName.isNullOrBlank()) {
                            env.put("fileName", item.attachmentName)
                        }
                    }
                }
            }
            return env.toString()
        }
    }
}
