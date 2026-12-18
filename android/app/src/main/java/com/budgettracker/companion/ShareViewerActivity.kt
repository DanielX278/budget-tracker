package com.budgettracker.companion

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import java.io.File
import java.util.concurrent.Executors

/**
 * Split-screen viewer invoked when sharing a PDF, receipt image, screenshot,
 * or email/text into the app (or after snapping a receipt photo).
 *
 * Top half renders a live pinch-zoomable PDF page or photo (or scrollable text);
 * bottom bar provides account pills, optional shorthand/voice note, and 1-tap Send.
 */
class ShareViewerActivity : ComponentActivity() {

    private val ioExecutor = Executors.newSingleThreadExecutor()

    private var kind: CaptureKind = CaptureKind.IMAGE
    private var preparedAttachmentFile: File? = null
    private val extraPreparedImageFiles = mutableListOf<Pair<File, String>>()
    private var attachmentMime: String = "image/jpeg"
    private var attachmentName: String = "capture"
    private var sharedPlainText: String? = null
    private var selectedAccount: String? = null

    private var pdfFd: ParcelFileDescriptor? = null
    private var pdfRenderer: PdfRenderer? = null
    private var pdfPageIndex = 0

    private lateinit var titleView: TextView
    private lateinit var docCanvas: DocumentCanvasView
    private lateinit var textPreviewScroll: ScrollView
    private lateinit var textPreviewBody: TextView
    private lateinit var pdfPagerRow: LinearLayout
    private lateinit var pdfPageLabel: TextView
    private lateinit var accountRow: LinearLayout
    private lateinit var noteInput: EditText
    private lateinit var voiceBtn: TextView
    private lateinit var sendBtn: TextView
    private var voiceHelper: VoiceCaptureHelper? = null

    private val requestMicPerm = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            voiceHelper?.start()
        } else {
            Toast.makeText(this, "Microphone permission denied", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        selectedAccount = intent.getStringExtra(EXTRA_ACCOUNT_HINT)?.takeIf { it.isNotBlank() }

        buildLayout()
        initVoice()
        renderAccounts()
        loadIncomingPayload()
    }

    private fun buildLayout() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(UiStyle.CANVAS_PORCELAIN)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        // Top bar
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(UiStyle.dp(this@ShareViewerActivity, 16), UiStyle.dp(this@ShareViewerActivity, 12), UiStyle.dp(this@ShareViewerActivity, 16), UiStyle.dp(this@ShareViewerActivity, 8))
        }
        val closeBtn = UiStyle.pillButton(
            this,
            "Close",
            fillColor = UiStyle.SURFACE_STONE,
            textColor = UiStyle.INK_PRIMARY,
            horizontalDp = 14,
            verticalDp = 8,
        ) {
            cleanupTempIfUnsent()
            finish()
        }
        titleView = TextView(this).apply {
            text = "Preview & Log"
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = UiStyle.manropeBold(this@ShareViewerActivity)
            maxLines = 1
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = UiStyle.dp(this@ShareViewerActivity, 12)
            }
        }
        topBar.addView(closeBtn)
        topBar.addView(titleView)
        root.addView(topBar)

        // Document preview container (top 60%)
        val previewFrame = FrameLayout(this).apply {
            background = UiStyle.roundedBg(this@ShareViewerActivity, UiStyle.SURFACE_STONE, 24)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f,
            ).apply {
                setMargins(
                    UiStyle.dp(this@ShareViewerActivity, 14),
                    UiStyle.dp(this@ShareViewerActivity, 4),
                    UiStyle.dp(this@ShareViewerActivity, 14),
                    UiStyle.dp(this@ShareViewerActivity, 10),
                )
            }
            clipToOutline = true
        }

        docCanvas = DocumentCanvasView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }
        previewFrame.addView(docCanvas)

        textPreviewScroll = ScrollView(this).apply {
            visibility = View.GONE
            setPadding(UiStyle.dp(this@ShareViewerActivity, 16), UiStyle.dp(this@ShareViewerActivity, 16), UiStyle.dp(this@ShareViewerActivity, 16), UiStyle.dp(this@ShareViewerActivity, 16))
        }
        textPreviewBody = TextView(this).apply {
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setLineSpacing(0f, 1.35f)
        }
        textPreviewScroll.addView(textPreviewBody)
        previewFrame.addView(textPreviewScroll)

        // Floating PDF pagination bar
        pdfPagerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            visibility = View.GONE
            background = UiStyle.pillBg(this@ShareViewerActivity, Color.argb(235, 255, 255, 255), UiStyle.BORDER_HAIRLINE)
            setPadding(UiStyle.dp(this@ShareViewerActivity, 6), UiStyle.dp(this@ShareViewerActivity, 4), UiStyle.dp(this@ShareViewerActivity, 6), UiStyle.dp(this@ShareViewerActivity, 4))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL,
            ).apply {
                bottomMargin = UiStyle.dp(this@ShareViewerActivity, 12)
            }
        }
        val prevBtn = UiStyle.pillButton(this, "Prev", UiStyle.SURFACE_STONE, UiStyle.INK_PRIMARY, 12, 6) {
            if (pdfPageIndex > 0) renderPdfPage(pdfPageIndex - 1)
        }
        pdfPageLabel = TextView(this).apply {
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = UiStyle.jetBrainsMono(this@ShareViewerActivity)
            UiStyle.applyTabularNums(this)
            setPadding(UiStyle.dp(this@ShareViewerActivity, 12), 0, UiStyle.dp(this@ShareViewerActivity, 12), 0)
        }
        val nextBtn = UiStyle.pillButton(this, "Next", UiStyle.SURFACE_STONE, UiStyle.INK_PRIMARY, 12, 6) {
            val total = pdfRenderer?.pageCount ?: 0
            if (pdfPageIndex + 1 < total) renderPdfPage(pdfPageIndex + 1)
        }
        pdfPagerRow.addView(prevBtn)
        pdfPagerRow.addView(pdfPageLabel)
        pdfPagerRow.addView(nextBtn)
        previewFrame.addView(pdfPagerRow)

        root.addView(previewFrame)

        // Bottom capture sheet
        val bottomSheet = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiStyle.roundedBg(this@ShareViewerActivity, UiStyle.SURFACE_STONE, 28)
            setPadding(
                UiStyle.dp(this@ShareViewerActivity, 16),
                UiStyle.dp(this@ShareViewerActivity, 14),
                UiStyle.dp(this@ShareViewerActivity, 16),
                UiStyle.dp(this@ShareViewerActivity, 16),
            )
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                setMargins(
                    UiStyle.dp(this@ShareViewerActivity, 14),
                    0,
                    UiStyle.dp(this@ShareViewerActivity, 14),
                    UiStyle.dp(this@ShareViewerActivity, 14),
                )
            }
        }

        val hintLabel = TextView(this).apply {
            text = "Optional note while reading (e.g. 48.90 electric bill) — or send as-is"
            setTextColor(UiStyle.INK_SECONDARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        }
        bottomSheet.addView(hintLabel)
        bottomSheet.addView(UiStyle.spacer(this, 8))

        val accountScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
        }
        accountRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        accountScroll.addView(accountRow)
        bottomSheet.addView(accountScroll)
        bottomSheet.addView(UiStyle.spacer(this, 10))

        // Composer input + Voice mic
        val inputRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = UiStyle.roundedBg(this@ShareViewerActivity, UiStyle.SURFACE_WHITE, 18)
            setPadding(
                UiStyle.dp(this@ShareViewerActivity, 12),
                UiStyle.dp(this@ShareViewerActivity, 4),
                UiStyle.dp(this@ShareViewerActivity, 6),
                UiStyle.dp(this@ShareViewerActivity, 4),
            )
        }
        noteInput = EditText(this).apply {
            hint = "Amount, merchant, or note…"
            setHintTextColor(UiStyle.INK_MUTED)
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            background = null
            maxLines = 2
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        voiceBtn = UiStyle.pillButton(
            this,
            "Mic",
            fillColor = UiStyle.SURFACE_STONE,
            textColor = UiStyle.INK_PRIMARY,
            horizontalDp = 12,
            verticalDp = 8,
        ) {
            onVoicePressed()
        }
        inputRow.addView(noteInput)
        inputRow.addView(voiceBtn)
        bottomSheet.addView(inputRow)
        bottomSheet.addView(UiStyle.spacer(this, 10))

        sendBtn = UiStyle.pillButton(
            this,
            "Send to Inbox",
            fillColor = UiStyle.INK_PRIMARY,
            textColor = UiStyle.SURFACE_WHITE,
            horizontalDp = 20,
            verticalDp = 12,
        ) {
            enqueueAndFinish()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            )
        }
        bottomSheet.addView(sendBtn)
        root.addView(bottomSheet)
        setContentView(root)
    }

    private fun initVoice() {
        voiceHelper = VoiceCaptureHelper(
            context = this,
            onStateChanged = { active, label ->
                runOnUiThread {
                    voiceBtn.text = if (active) "Stop" else "Mic"
                    voiceBtn.background = UiStyle.pillBg(
                        this,
                        if (active) UiStyle.ALERT_CONTAINER else UiStyle.SURFACE_STONE,
                    )
                    voiceBtn.setTextColor(if (active) UiStyle.ALERT_TEXT else UiStyle.INK_PRIMARY)
                    if (active && label.isNotBlank()) {
                        noteInput.hint = label
                    } else {
                        noteInput.hint = "Amount, merchant, or note…"
                    }
                }
            },
            onTranscript = { text, _ ->
                runOnUiThread {
                    noteInput.setText(text)
                    noteInput.setSelection(text.length)
                }
            },
            onAudioClipReady = { clip ->
                clip.delete()
                runOnUiThread {
                    Toast.makeText(this, "Dictation unavailable on this device", Toast.LENGTH_SHORT).show()
                }
            },
            onError = { msg ->
                runOnUiThread {
                    Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
                }
            },
        )
    }

    private fun onVoicePressed() {
        if (voiceHelper?.isActive == true) {
            voiceHelper?.stop()
            return
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            voiceHelper?.start()
        } else {
            requestMicPerm.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun renderAccounts() {
        accountRow.removeAllViews()
        val accounts = CompanionPrefs.getCachedMeta(this)?.visibleAccounts.orEmpty()
        if (accounts.isEmpty()) return

        val autoPill = makeAccountChip("Auto", selectedAccount == null) {
            selectedAccount = null
            renderAccounts()
        }
        accountRow.addView(autoPill)

        for (acc in accounts) {
            val chip = makeAccountChip(acc.name, selectedAccount == acc.name) {
                selectedAccount = if (selectedAccount == acc.name) null else acc.name
                renderAccounts()
            }
            accountRow.addView(chip)
        }
    }

    private fun makeAccountChip(label: String, active: Boolean, onClick: () -> Unit): TextView {
        return TextView(this).apply {
            text = label
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = UiStyle.manropeSemiBold(this@ShareViewerActivity)
            setTextColor(if (active) UiStyle.SURFACE_WHITE else UiStyle.INK_PRIMARY)
            background = UiStyle.pillBg(this@ShareViewerActivity, if (active) UiStyle.INK_PRIMARY else UiStyle.SURFACE_WHITE)
            setPadding(
                UiStyle.dp(this@ShareViewerActivity, 14),
                UiStyle.dp(this@ShareViewerActivity, 7),
                UiStyle.dp(this@ShareViewerActivity, 14),
                UiStyle.dp(this@ShareViewerActivity, 7),
            )
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                marginEnd = UiStyle.dp(this@ShareViewerActivity, 8)
            }
            setOnClickListener { onClick() }
        }
    }

    @Suppress("DEPRECATION")
    private fun extractIncomingUris(): List<Uri> {
        if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
            val list: ArrayList<Uri>? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
            }
            if (!list.isNullOrEmpty()) return list
        }
        val streamUri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
            intent.getParcelableExtra(Intent.EXTRA_STREAM)
        }
        return listOfNotNull(streamUri ?: intent.data)
    }

    private fun looksLikePdf(uri: Uri, mime: String): Boolean {
        if (mime.equals("application/pdf", ignoreCase = true)) return true
        val name = MediaUtils.queryDisplayName(this, uri)
        if (name?.endsWith(".pdf", ignoreCase = true) == true) return true
        return try {
            contentResolver.openInputStream(uri)?.use { input ->
                val header = ByteArray(5)
                val read = input.read(header)
                read >= 4 && String(header, 0, 4) == "%PDF"
            } ?: false
        } catch (_: Exception) {
            false
        }
    }

    private fun loadIncomingPayload() {
        val internalPath = intent.getStringExtra(EXTRA_LOCAL_FILE_PATH)
        val incomingUris = extractIncomingUris()
        val incomingUri = incomingUris.firstOrNull()
        val mime = (intent.getStringExtra(EXTRA_MIME_TYPE) ?: intent.type ?: incomingUri?.let { contentResolver.getType(it) }).orEmpty()
        val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
        val sharedSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim()

        sendBtn.isEnabled = false
        sendBtn.alpha = 0.5f

        ioExecutor.execute {
            try {
                when {
                    !internalPath.isNullOrBlank() -> {
                        val raw = File(internalPath)
                        val compressed = MediaUtils.compressImageFile(this, raw)
                        raw.delete()
                        kind = CaptureKind.IMAGE
                        attachmentMime = "image/jpeg"
                        attachmentName = "receipt.jpg"
                        preparedAttachmentFile = compressed
                        val bmp = BitmapFactory.decodeFile(compressed.absolutePath)
                        runOnUiThread {
                            titleView.text = "Receipt Photo"
                            docCanvas.visibility = View.VISIBLE
                            textPreviewScroll.visibility = View.GONE
                            docCanvas.displayBitmap(bmp)
                            enableSend()
                        }
                    }
                    incomingUri != null && (mime.startsWith("image/") || isImageName(MediaUtils.queryDisplayName(this, incomingUri))) -> {
                        val name = MediaUtils.queryDisplayName(this, incomingUri) ?: "receipt.jpg"
                        val compressed = MediaUtils.saveCompressedImage(this, incomingUri)
                        extraPreparedImageFiles.clear()
                        for (extraUri in incomingUris.drop(1).take(9)) {
                            val extraName = MediaUtils.queryDisplayName(this, extraUri) ?: "receipt.jpg"
                            val extraFile = MediaUtils.saveCompressedImage(this, extraUri)
                            extraPreparedImageFiles.add(extraFile to extraName)
                        }
                        kind = CaptureKind.IMAGE
                        attachmentMime = "image/jpeg"
                        attachmentName = name
                        preparedAttachmentFile = compressed
                        val bmp = BitmapFactory.decodeFile(compressed.absolutePath)
                        val extraCount = extraPreparedImageFiles.size
                        runOnUiThread {
                            titleView.text = if (extraCount > 0) "$name (+$extraCount more)" else name
                            docCanvas.visibility = View.VISIBLE
                            textPreviewScroll.visibility = View.GONE
                            docCanvas.displayBitmap(bmp)
                            enableSend()
                        }
                    }
                    incomingUri != null && looksLikePdf(incomingUri, mime) -> {
                        val name = MediaUtils.queryDisplayName(this, incomingUri) ?: "document.pdf"
                        val pdfFile = MediaUtils.copyUriToAttachment(this, incomingUri, "pdf")
                        kind = CaptureKind.FILE
                        attachmentMime = "application/pdf"
                        attachmentName = name
                        preparedAttachmentFile = pdfFile
                        val fd = ParcelFileDescriptor.open(pdfFile, ParcelFileDescriptor.MODE_READ_ONLY)
                        val renderer = PdfRenderer(fd)
                        pdfFd = fd
                        pdfRenderer = renderer
                        runOnUiThread {
                            titleView.text = name
                            docCanvas.visibility = View.VISIBLE
                            textPreviewScroll.visibility = View.GONE
                            renderPdfPage(0)
                            enableSend()
                        }
                    }
                    incomingUri != null -> {
                        val name = MediaUtils.queryDisplayName(this, incomingUri) ?: "shared.txt"
                        val text = MediaUtils.readTextFromUri(this, incomingUri)
                        kind = CaptureKind.TEXT
                        sharedPlainText = text
                        attachmentName = name
                        runOnUiThread {
                            titleView.text = name
                            docCanvas.visibility = View.GONE
                            textPreviewScroll.visibility = View.VISIBLE
                            textPreviewBody.text = text.ifBlank { "(Empty text file)" }
                            enableSend()
                        }
                    }
                    !sharedText.isNullOrBlank() -> {
                        val combined = listOfNotNull(sharedSubject?.takeIf { it.isNotBlank() }, sharedText)
                            .joinToString("\n\n")
                        kind = CaptureKind.TEXT
                        sharedPlainText = combined
                        attachmentName = "Shared text"
                        runOnUiThread {
                            titleView.text = "Shared Note"
                            docCanvas.visibility = View.GONE
                            textPreviewScroll.visibility = View.VISIBLE
                            textPreviewBody.text = combined
                            enableSend()
                        }
                    }
                    else -> {
                        runOnUiThread {
                            Toast.makeText(this, "Unsupported shared item", Toast.LENGTH_SHORT).show()
                            finish()
                        }
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this, e.message ?: "Failed to load document", Toast.LENGTH_LONG).show()
                    finish()
                }
            }
        }
    }

    private fun renderPdfPage(index: Int) {
        val renderer = pdfRenderer ?: return
        if (index < 0 || index >= renderer.pageCount) return
        pdfPageIndex = index
        pdfPagerRow.visibility = if (renderer.pageCount > 1) View.VISIBLE else View.GONE
        pdfPageLabel.text = "${index + 1} / ${renderer.pageCount}"

        ioExecutor.execute {
            try {
                renderer.openPage(index).use { page ->
                    val targetWidth = (resources.displayMetrics.widthPixels * 1.6f).toInt().coerceIn(720, 2000)
                    val targetHeight = (targetWidth.toFloat() * page.height / page.width.coerceAtLeast(1)).toInt().coerceAtLeast(1)
                    val bmp = Bitmap.createBitmap(targetWidth, targetHeight, Bitmap.Config.ARGB_8888)
                    bmp.eraseColor(Color.WHITE)
                    page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    runOnUiThread {
                        docCanvas.displayBitmap(bmp)
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this, "Could not render PDF page: ${e.message}", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    private fun isImageName(name: String?): Boolean {
        if (name == null) return false
        val lower = name.lowercase()
        return lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".png") || lower.endsWith(".webp")
    }

    private fun enableSend() {
        sendBtn.isEnabled = true
        sendBtn.alpha = 1f
    }

    private fun enqueueAndFinish() {
        voiceHelper?.stop()
        val typedNote = noteInput.text.toString().trim()
        val effectiveNote = when (kind) {
            CaptureKind.TEXT -> {
                if (typedNote.isNotEmpty()) typedNote else sharedPlainText
            }
            else -> typedNote.takeIf { it.isNotEmpty() }
        }
        val summary = buildString {
            if (!typedNote.isNullOrBlank()) {
                append(typedNote.take(80))
            } else if (kind == CaptureKind.TEXT) {
                append((sharedPlainText ?: "Shared note").take(80))
            } else {
                append(attachmentName)
            }
        }

        OutboxDb.get(this).enqueue(
            kind = kind,
            previewSummary = summary,
            accountHint = selectedAccount,
            noteText = effectiveNote,
            attachmentPath = preparedAttachmentFile?.absolutePath,
            attachmentMime = if (preparedAttachmentFile != null) attachmentMime else null,
            attachmentName = if (preparedAttachmentFile != null) attachmentName else null,
        )
        // Ownership transferred to OutboxDb — prevent cleanup on destroy
        preparedAttachmentFile = null

        for ((extraFile, extraName) in extraPreparedImageFiles) {
            OutboxDb.get(this).enqueue(
                kind = CaptureKind.IMAGE,
                previewSummary = if (typedNote.isNotBlank()) typedNote.take(80) else extraName,
                accountHint = selectedAccount,
                noteText = effectiveNote,
                attachmentPath = extraFile.absolutePath,
                attachmentMime = "image/jpeg",
                attachmentName = extraName,
            )
        }
        extraPreparedImageFiles.clear()

        sendBroadcast(Intent(CompanionPrefs.ACTION_SYNC_UPDATED).setPackage(packageName))
        DriveSyncWorker.enqueueNow(this)
        Toast.makeText(this, "Queued for Google Drive inbox", Toast.LENGTH_SHORT).show()
        finish()
    }

    private fun cleanupTempIfUnsent() {
        preparedAttachmentFile?.let {
            try {
                it.delete()
            } catch (_: Exception) {
                // ignore
            }
        }
        preparedAttachmentFile = null
        for ((extraFile, _) in extraPreparedImageFiles) {
            try {
                extraFile.delete()
            } catch (_: Exception) {
                // ignore
            }
        }
        extraPreparedImageFiles.clear()
    }

    override fun onDestroy() {
        super.onDestroy()
        voiceHelper?.release()
        try {
            pdfRenderer?.close()
            pdfFd?.close()
        } catch (_: Exception) {
            // ignore
        }
        cleanupTempIfUnsent()
        ioExecutor.shutdown()
    }

    companion object {
        const val EXTRA_LOCAL_FILE_PATH = "extra_local_file_path"
        const val EXTRA_MIME_TYPE = "extra_mime_type"
        const val EXTRA_ACCOUNT_HINT = "extra_account_hint"
    }
}
