package com.budgettracker.companion

import android.accounts.Account
import android.content.Context
import com.google.android.gms.auth.GoogleAuthUtil
import com.google.android.gms.auth.UserRecoverableAuthException
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID

/**
 * Zero-dependency Google Drive REST v3 client (`drive.file` scope).
 * Shares the exact `Budget Tracker/` folder contract (`vault/meta.json` + `inbox/`)
 * with the GitHub Pages web app.
 */
object DriveClient {

    const val DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file"
    private const val OAUTH_SCOPE = "oauth2:$DRIVE_FILE_SCOPE"
    private const val DRIVE_API = "https://www.googleapis.com/drive/v3"
    private const val DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3"
    private const val ROOT_FOLDER_NAME = "Budget Tracker"

    class AuthRequiredException(val messageText: String, val causeErr: Throwable? = null) :
        IOException(messageText, causeErr)

    private fun acquireAccessToken(context: Context): String {
        val email = CompanionPrefs.getDriveAccountEmail(context)
            ?: throw AuthRequiredException("Sign in with Google Drive in Settings")
        val account = Account(email, GoogleAuthUtil.GOOGLE_ACCOUNT_TYPE)
        return try {
            GoogleAuthUtil.getToken(context.applicationContext, account, OAUTH_SCOPE)
        } catch (e: UserRecoverableAuthException) {
            throw AuthRequiredException("Re-authorize Google Drive in Settings", e)
        } catch (e: Exception) {
            throw IOException("Google token error: ${e.message}", e)
        }
    }

    private fun <T> withValidToken(context: Context, block: (token: String) -> T): T {
        val firstToken = acquireAccessToken(context)
        return try {
            block(firstToken)
        } catch (e: UnauthorizedHttpException) {
            try {
                GoogleAuthUtil.clearToken(context.applicationContext, firstToken)
            } catch (_: Exception) {
                // ignore
            }
            val freshToken = acquireAccessToken(context)
            block(freshToken)
        }
    }

    private class UnauthorizedHttpException : IOException("HTTP 401")

    fun ensureFolders(context: Context): Triple<String, String, String> {
        return withValidToken(context) { token ->
            ensureFoldersWithToken(context, token)
        }
    }

    private fun ensureFoldersWithToken(
        context: Context,
        token: String,
    ): Triple<String, String, String> {
        val cached = CompanionPrefs.getCachedFolderIds(context)
        if (cached != null) {
            try {
                val check = httpGetJson(
                    token,
                    "$DRIVE_API/files/${encode(cached.first)}?fields=id,trashed",
                )
                if (check.optString("id").isNotEmpty() && !check.optBoolean("trashed", false)) {
                    return cached
                }
            } catch (e: UnauthorizedHttpException) {
                throw e
            } catch (_: Exception) {
                CompanionPrefs.clearCachedFolderIds(context)
            }
        }

        val rootId = findOrCreateFolder(token, ROOT_FOLDER_NAME, "root")
        val vaultId = findOrCreateFolder(token, "vault", rootId)
        val inboxId = findOrCreateFolder(token, "inbox", rootId)
        findOrCreateFolder(token, "processed", rootId)
        findOrCreateFolder(token, "failed", rootId)

        CompanionPrefs.saveCachedFolderIds(context, rootId, vaultId, inboxId)
        return Triple(rootId, vaultId, inboxId)
    }

    fun fetchVaultMeta(context: Context): SyncedVaultMeta? {
        return withValidToken(context) { token ->
            val (_, vaultId, _) = ensureFoldersWithToken(context, token)
            val q = "name = 'meta.json' and '${escapeQuery(vaultId)}' in parents and trashed = false"
            val listUrl = "$DRIVE_API/files?q=${encode(q)}&fields=files(id,modifiedTime)&orderBy=modifiedTime+desc&pageSize=2"
            val listed = httpGetJson(token, listUrl)
            val files = listed.optJSONArray("files")
            val fileId = files?.optJSONObject(0)?.optString("id")?.takeIf { it.isNotBlank() }
                ?: return@withValidToken null

            val rawJson = httpGetText(token, "$DRIVE_API/files/${encode(fileId)}?alt=media")
            val meta = SyncedVaultMeta.fromJsonString(rawJson)
            if (meta != null) {
                CompanionPrefs.saveCachedMeta(context, meta)
            }
            meta
        }
    }

    fun uploadCaptureJson(
        context: Context,
        fileName: String,
        jsonBody: String,
    ): String {
        return withValidToken(context) { token ->
            val (_, _, inboxId) = ensureFoldersWithToken(context, token)
            val boundary = "bt_and_${UUID.randomUUID().toString().replace("-", "")}"
            val metadata = JSONObject().apply {
                put("name", fileName)
                put("mimeType", "application/json")
                put("parents", JSONArray().put(inboxId))
            }.toString()

            val conn = (URL("$DRIVE_UPLOAD_API/files?uploadType=multipart&fields=id").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 20_000
                readTimeout = 45_000
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "multipart/related; boundary=$boundary")
            }

            try {
                BufferedOutputStream(conn.outputStream).use { out ->
                    val prefix = "--$boundary\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n$metadata\r\n" +
                        "--$boundary\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"
                    val suffix = "\r\n--$boundary--"
                    out.write(prefix.toByteArray(Charsets.UTF_8))
                    out.write(jsonBody.toByteArray(Charsets.UTF_8))
                    out.write(suffix.toByteArray(Charsets.UTF_8))
                    out.flush()
                }
                val code = conn.responseCode
                if (code == 401) throw UnauthorizedHttpException()
                val body = readStream(if (code in 200..299) conn.inputStream else conn.errorStream)
                if (code !in 200..299) {
                    throw IOException("Drive upload failed ($code): ${body.take(180)}")
                }
                JSONObject(body).optString("id").ifBlank { "uploaded" }
            } finally {
                conn.disconnect()
            }
        }
    }

    private fun findOrCreateFolder(token: String, name: String, parentId: String): String {
        val q = "name = '${escapeQuery(name)}' and mimeType = 'application/vnd.google-apps.folder' and '${escapeQuery(parentId)}' in parents and trashed = false"
        val url = "$DRIVE_API/files?q=${encode(q)}&fields=files(id,name)&orderBy=createdTime+asc&pageSize=3&spaces=drive"
        val listed = httpGetJson(token, url)
        val existingId = listed.optJSONArray("files")?.optJSONObject(0)?.optString("id")
        if (!existingId.isNullOrBlank()) return existingId

        val payload = JSONObject().apply {
            put("name", name)
            put("mimeType", "application/vnd.google-apps.folder")
            put("parents", JSONArray().put(parentId))
        }.toString()
        val created = httpPostJson(token, "$DRIVE_API/files?fields=id", payload)
        return created.getString("id")
    }

    private fun httpGetJson(token: String, url: String): JSONObject =
        JSONObject(httpGetText(token, url))

    private fun httpGetText(token: String, url: String): String {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15_000
            readTimeout = 25_000
            setRequestProperty("Authorization", "Bearer $token")
        }
        return try {
            val code = conn.responseCode
            if (code == 401) throw UnauthorizedHttpException()
            val body = readStream(if (code in 200..299) conn.inputStream else conn.errorStream)
            if (code !in 200..299) {
                throw IOException("Drive API $code: ${body.take(180)}")
            }
            body
        } finally {
            conn.disconnect()
        }
    }

    private fun httpPostJson(token: String, url: String, jsonBody: String): JSONObject {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 15_000
            readTimeout = 25_000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "application/json; charset=UTF-8")
        }
        return try {
            conn.outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            if (code == 401) throw UnauthorizedHttpException()
            val body = readStream(if (code in 200..299) conn.inputStream else conn.errorStream)
            if (code !in 200..299) {
                throw IOException("Drive POST $code: ${body.take(180)}")
            }
            JSONObject(body)
        } finally {
            conn.disconnect()
        }
    }

    private fun readStream(stream: java.io.InputStream?): String =
        stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""

    private fun escapeQuery(raw: String): String =
        raw.replace("\\", "\\\\").replace("'", "\\'")

    private fun encode(raw: String): String =
        URLEncoder.encode(raw, "UTF-8")
}
