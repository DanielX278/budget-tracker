package com.budgettracker.companion

import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.UUID

object MediaUtils {

    private const val MAX_IMAGE_DIM = 1280
    private const val JPEG_QUALITY = 78
    private const val MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024 // 10 MB safety cap

    fun attachmentsDir(context: Context): File =
        File(context.applicationContext.filesDir, "attachments").apply { mkdirs() }

    fun cameraCacheDir(context: Context): File =
        File(context.applicationContext.cacheDir, "camera").apply { mkdirs() }

    fun queryDisplayName(context: Context, uri: Uri): String? {
        return try {
            context.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME),
                null,
                null,
                null,
            )?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Copies a shared/picked image URI into app-private storage as a compressed
     * EXIF-rotated JPEG (<= 1280px, ~120 KB) suitable for Drive upload and OCR/AI.
     */
    fun saveCompressedImage(context: Context, uri: Uri): File {
        val rawTemp = copyUriToFile(context, uri, File(context.cacheDir, "tmp_img_${UUID.randomUUID()}"))
        try {
            return compressImageFile(context, rawTemp)
        } finally {
            rawTemp.delete()
        }
    }

    fun compressImageFile(context: Context, sourceFile: File): File {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(sourceFile.absolutePath, bounds)
        val longest = maxOf(bounds.outWidth, bounds.outHeight).coerceAtLeast(1)
        var sampleSize = 1
        while (longest / (sampleSize * 2) >= MAX_IMAGE_DIM) {
            sampleSize *= 2
        }

        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        var bitmap = BitmapFactory.decodeFile(sourceFile.absolutePath, decodeOpts)
            ?: throw IllegalStateException("Could not decode receipt image")

        bitmap = applyExifRotation(bitmap, sourceFile)

        val scale = MAX_IMAGE_DIM.toFloat() / maxOf(bitmap.width, bitmap.height).coerceAtLeast(1)
        if (scale < 1f) {
            val scaled = Bitmap.createScaledBitmap(
                bitmap,
                (bitmap.width * scale).toInt().coerceAtLeast(1),
                (bitmap.height * scale).toInt().coerceAtLeast(1),
                true,
            )
            if (scaled != bitmap) bitmap.recycle()
            bitmap = scaled
        }

        val outFile = File(attachmentsDir(context), "img_${UUID.randomUUID()}.jpg")
        FileOutputStream(outFile).use { fos ->
            bitmap.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, fos)
        }
        bitmap.recycle()
        return outFile
    }

    private fun applyExifRotation(bitmap: Bitmap, file: File): Bitmap {
        val orientation = try {
            ExifInterface(file.absolutePath).getAttributeInt(
                ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL,
            )
        } catch (_: Exception) {
            ExifInterface.ORIENTATION_NORMAL
        }
        val degrees = when (orientation) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
        if (degrees == 0f) return bitmap
        val matrix = Matrix().apply { postRotate(degrees) }
        val rotated = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
        if (rotated != bitmap) bitmap.recycle()
        return rotated
    }

    fun copyUriToAttachment(context: Context, uri: Uri, extension: String): File {
        val cleanExt = extension.replace(Regex("[^a-zA-Z0-9]"), "").ifBlank { "bin" }
        val outFile = File(attachmentsDir(context), "doc_${UUID.randomUUID()}.$cleanExt")
        return copyUriToFile(context, uri, outFile)
    }

    private fun copyUriToFile(context: Context, uri: Uri, dest: File): File {
        var total = 0L
        context.contentResolver.openInputStream(uri)?.use { input ->
            FileOutputStream(dest).use { output ->
                val buffer = ByteArray(16 * 1024)
                while (true) {
                    val read = input.read(buffer)
                    if (read <= 0) break
                    total += read
                    if (total > MAX_ATTACHMENT_BYTES) {
                        dest.delete()
                        throw IllegalArgumentException("File exceeds 10 MB companion limit")
                    }
                    output.write(buffer, 0, read)
                }
            }
        } ?: throw IllegalStateException("Could not open shared file")
        return dest
    }

    fun fileToBase64(file: File): String {
        val bytes = file.readBytes()
        return Base64.encodeToString(bytes, Base64.NO_WRAP)
    }

    fun readTextFromUri(context: Context, uri: Uri, maxChars: Int = 40_000): String {
        val baos = ByteArrayOutputStream()
        context.contentResolver.openInputStream(uri)?.use { input ->
            val buf = ByteArray(4096)
            var remaining = maxChars * 2
            while (remaining > 0) {
                val r = input.read(buf, 0, minOf(buf.size, remaining))
                if (r <= 0) break
                baos.write(buf, 0, r)
                remaining -= r
            }
        }
        return baos.toString(Charsets.UTF_8.name()).take(maxChars)
    }

    /**
     * Returns this APK's signing certificate SHA-1 (colon-hex) so the user can
     * copy-paste it directly into Google Cloud Console for Android OAuth setup.
     */
    @Suppress("DEPRECATION")
    fun getSigningSha1(context: Context): String {
        return try {
            val pm = context.packageManager
            val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val info = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
                val signingInfo = info.signingInfo
                if (signingInfo.hasMultipleSigners()) {
                    signingInfo.apkContentsSigners
                } else {
                    signingInfo.signingCertificateHistory
                }
            } else {
                pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES).signatures
            }
            val certBytes = signatures?.firstOrNull()?.toByteArray() ?: return "Unavailable"
            val digest = MessageDigest.getInstance("SHA-1").digest(certBytes)
            digest.joinToString(":") { "%02X".format(it) }
        } catch (_: Exception) {
            "Unavailable"
        }
    }
}
