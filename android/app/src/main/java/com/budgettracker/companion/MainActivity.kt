package com.budgettracker.companion

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File
import java.util.UUID

/**
 * Minimal Companion Home matching Budget Tracker's MobileCaptureView:
 * - Masked remaining balance + 1-tap account pills synced from Drive `vault/meta.json`
 * - Snap Receipt (Camera -> preview/send) & Open Document (PDF/Image viewer)
 * - Quick text & voice expense composer
 * - Recent outbox feed (manual captures + auto-captured Wallet/bank notifications)
 */
class MainActivity : ComponentActivity() {

    private var balancesVisible = false
    private var selectedAccount: String? = null
    private var pendingCameraFile: File? = null

    private lateinit var syncStatusPill: TextView
    private lateinit var freshnessLabel: TextView
    private lateinit var revealBtn: TextView
    private lateinit var totalBalanceView: TextView
    private lateinit var accountPillsRow: LinearLayout
    private lateinit var selectedAccountStrip: LinearLayout
    private lateinit var selectedAccountLabel: TextView
    private lateinit var voiceStatusStrip: LinearLayout
    private lateinit var voiceStatusText: TextView
    private lateinit var composerInput: EditText
    private lateinit var micBtn: TextView
    private lateinit var outboxHeaderRow: LinearLayout
    private lateinit var clearSyncedBtn: TextView
    private lateinit var outboxContainer: LinearLayout

    private var voiceHelper: VoiceCaptureHelper? = null

    private val syncReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            refreshUi()
        }
    }

    private val takePhotoLauncher = registerForActivityResult(
        ActivityResultContracts.TakePicture(),
    ) { saved ->
        val file = pendingCameraFile
        pendingCameraFile = null
        if (saved && file != null && file.exists() && file.length() > 0) {
            val intent = Intent(this, ShareViewerActivity::class.java).apply {
                putExtra(ShareViewerActivity.EXTRA_LOCAL_FILE_PATH, file.absolutePath)
                putExtra(ShareViewerActivity.EXTRA_MIME_TYPE, "image/jpeg")
                putExtra(ShareViewerActivity.EXTRA_ACCOUNT_HINT, selectedAccount)
            }
            startActivity(intent)
        } else {
            file?.delete()
        }
    }

    private val openDocLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri: Uri? ->
        if (uri != null) {
            val mime = contentResolver.getType(uri) ?: "*/*"
            val intent = Intent(this, ShareViewerActivity::class.java).apply {
                action = Intent.ACTION_SEND
                type = mime
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(ShareViewerActivity.EXTRA_ACCOUNT_HINT, selectedAccount)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(intent)
        }
    }

    private val requestCameraPerm = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) launchCamera() else Toast.makeText(this, "Camera permission denied", Toast.LENGTH_SHORT).show()
    }

    private val requestMicPerm = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) voiceHelper?.start() else Toast.makeText(this, "Microphone permission denied", Toast.LENGTH_SHORT).show()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildLayout()
        initVoice()
        refreshUi()
    }

    override fun onStart() {
        super.onStart()
        val filter = IntentFilter(CompanionPrefs.ACTION_SYNC_UPDATED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(syncReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(syncReceiver, filter)
        }
    }

    override fun onResume() {
        super.onResume()
        refreshUi()
        if (CompanionPrefs.getDriveAccountEmail(this) != null) {
            DriveSyncWorker.enqueueNow(this)
        }
    }

    override fun onStop() {
        super.onStop()
        try {
            unregisterReceiver(syncReceiver)
        } catch (_: Exception) {
            // ignore
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        voiceHelper?.release()
    }

    private fun buildLayout() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(UiStyle.CANVAS_PORCELAIN)
            isFillViewport = true
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(
                UiStyle.dp(this@MainActivity, 16),
                UiStyle.dp(this@MainActivity, 14),
                UiStyle.dp(this@MainActivity, 16),
                UiStyle.dp(this@MainActivity, 28),
            )
        }

        // 1. Minimal Header
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val title = TextView(this).apply {
            text = "Quick Capture"
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        syncStatusPill = TextView(this).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            setPadding(
                UiStyle.dp(this@MainActivity, 12),
                UiStyle.dp(this@MainActivity, 7),
                UiStyle.dp(this@MainActivity, 12),
                UiStyle.dp(this@MainActivity, 7),
            )
            setOnClickListener {
                if (CompanionPrefs.getDriveAccountEmail(this@MainActivity) == null) {
                    openSettings()
                } else {
                    DriveSyncWorker.enqueueNow(this@MainActivity)
                    Toast.makeText(this@MainActivity, "Syncing with Google Drive…", Toast.LENGTH_SHORT).show()
                }
            }
        }
        val settingsBtn = UiStyle.pillButton(
            this,
            "Settings",
            fillColor = UiStyle.SURFACE_STONE,
            textColor = UiStyle.INK_PRIMARY,
            horizontalDp = 13,
            verticalDp = 7,
        ) {
            openSettings()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                marginStart = UiStyle.dp(this@MainActivity, 8)
            }
        }
        header.addView(title)
        header.addView(syncStatusPill)
        header.addView(settingsBtn)
        root.addView(header)
        root.addView(UiStyle.spacer(this, 16))

        // 2. Pastel Sky Balance Hero Card (masked by default)
        val balanceCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiStyle.roundedBg(this@MainActivity, UiStyle.SKY_CONTAINER, 28)
            setPadding(
                UiStyle.dp(this@MainActivity, 20),
                UiStyle.dp(this@MainActivity, 18),
                UiStyle.dp(this@MainActivity, 20),
                UiStyle.dp(this@MainActivity, 18),
            )
        }

        val balanceTopRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val balanceMetaCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val balanceHeading = TextView(this).apply {
            text = "Remaining balance"
            setTextColor(UiStyle.SKY_TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        freshnessLabel = TextView(this).apply {
            setTextColor(UiStyle.INK_SECONDARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        }
        balanceMetaCol.addView(balanceHeading)
        balanceMetaCol.addView(freshnessLabel)

        revealBtn = UiStyle.pillButton(
            this,
            "Show",
            fillColor = UiStyle.SURFACE_WHITE,
            textColor = UiStyle.INK_PRIMARY,
            horizontalDp = 12,
            verticalDp = 6,
        ) {
            balancesVisible = !balancesVisible
            renderBalanceCard()
        }
        balanceTopRow.addView(balanceMetaCol)
        balanceTopRow.addView(revealBtn)
        balanceCard.addView(balanceTopRow)

        totalBalanceView = TextView(this).apply {
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 30f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            setPadding(0, UiStyle.dp(this@MainActivity, 10), 0, UiStyle.dp(this@MainActivity, 14))
            setOnClickListener {
                balancesVisible = !balancesVisible
                renderBalanceCard()
            }
        }
        balanceCard.addView(totalBalanceView)

        val pillsScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
        }
        accountPillsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        pillsScroll.addView(accountPillsRow)
        balanceCard.addView(pillsScroll)

        root.addView(balanceCard)
        root.addView(UiStyle.spacer(this, 14))

        // 3. Two Hero Capture Buttons: Snap Receipt & Open Document
        val actionGrid = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }

        val cameraCard = buildActionTile(
            titleText = "Snap Receipt",
            subtitleText = "Camera photo",
            fillColor = UiStyle.INK_PRIMARY,
            titleColor = UiStyle.SURFACE_WHITE,
            subtitleColor = android.graphics.Color.argb(190, 255, 255, 255),
        ) {
            onCameraPressed()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(0, UiStyle.dp(this@MainActivity, 104), 1f).apply {
                marginEnd = UiStyle.dp(this@MainActivity, 6)
            }
        }

        val docCard = buildActionTile(
            titleText = "Open File",
            subtitleText = "PDF, photo, email",
            fillColor = UiStyle.SURFACE_STONE,
            titleColor = UiStyle.INK_PRIMARY,
            subtitleColor = UiStyle.INK_SECONDARY,
        ) {
            openDocLauncher.launch(arrayOf("application/pdf", "image/*", "text/plain", "message/rfc822"))
        }.apply {
            layoutParams = LinearLayout.LayoutParams(0, UiStyle.dp(this@MainActivity, 104), 1f).apply {
                marginStart = UiStyle.dp(this@MainActivity, 6)
            }
        }

        actionGrid.addView(cameraCard)
        actionGrid.addView(docCard)
        root.addView(actionGrid)
        root.addView(UiStyle.spacer(this, 14))

        // 4. Warm-Stone Composer Card (Text + Voice)
        val composerCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiStyle.roundedBg(this@MainActivity, UiStyle.SURFACE_STONE, 24)
            setPadding(
                UiStyle.dp(this@MainActivity, 12),
                UiStyle.dp(this@MainActivity, 10),
                UiStyle.dp(this@MainActivity, 10),
                UiStyle.dp(this@MainActivity, 10),
            )
        }

        selectedAccountStrip = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            visibility = View.GONE
            setPadding(UiStyle.dp(this@MainActivity, 4), 0, UiStyle.dp(this@MainActivity, 4), UiStyle.dp(this@MainActivity, 6))
        }
        selectedAccountLabel = TextView(this).apply {
            setTextColor(UiStyle.INK_SECONDARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val clearAccBtn = TextView(this).apply {
            text = "Reset to Auto"
            setTextColor(UiStyle.SKY_TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            setOnClickListener {
                selectedAccount = null
                renderBalanceCard()
            }
        }
        selectedAccountStrip.addView(selectedAccountLabel)
        selectedAccountStrip.addView(clearAccBtn)
        composerCard.addView(selectedAccountStrip)

        voiceStatusStrip = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            visibility = View.GONE
            background = UiStyle.roundedBg(this@MainActivity, UiStyle.ALERT_CONTAINER, 14)
            setPadding(
                UiStyle.dp(this@MainActivity, 12),
                UiStyle.dp(this@MainActivity, 6),
                UiStyle.dp(this@MainActivity, 12),
                UiStyle.dp(this@MainActivity, 6),
            )
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                bottomMargin = UiStyle.dp(this@MainActivity, 6)
            }
        }
        voiceStatusText = TextView(this).apply {
            setTextColor(UiStyle.ALERT_TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val stopVoiceLabel = TextView(this).apply {
            text = "Stop"
            setTextColor(UiStyle.ALERT_TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            setOnClickListener { voiceHelper?.stop() }
        }
        voiceStatusStrip.addView(voiceStatusText)
        voiceStatusStrip.addView(stopVoiceLabel)
        composerCard.addView(voiceStatusStrip)

        val composerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        composerInput = EditText(this).apply {
            hint = "12.50 coffee, 45 coop…"
            setHintTextColor(UiStyle.INK_MUTED)
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f)
            background = null
            imeOptions = EditorInfo.IME_ACTION_SEND
            maxLines = 3
            setPadding(UiStyle.dp(this@MainActivity, 6), UiStyle.dp(this@MainActivity, 8), UiStyle.dp(this@MainActivity, 6), UiStyle.dp(this@MainActivity, 8))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            setOnEditorActionListener { _, actionId, _ ->
                if (actionId == EditorInfo.IME_ACTION_SEND) {
                    submitTextCapture()
                    true
                } else {
                    false
                }
            }
        }
        micBtn = UiStyle.pillButton(
            this,
            "Voice",
            fillColor = UiStyle.SURFACE_WHITE,
            textColor = UiStyle.INK_PRIMARY,
            horizontalDp = 12,
            verticalDp = 9,
        ) {
            onVoicePressed()
        }.apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                marginEnd = UiStyle.dp(this@MainActivity, 6)
            }
        }
        val sendBtn = UiStyle.pillButton(
            this,
            "Log",
            fillColor = UiStyle.INK_PRIMARY,
            textColor = UiStyle.SURFACE_WHITE,
            horizontalDp = 15,
            verticalDp = 9,
        ) {
            submitTextCapture()
        }

        composerRow.addView(composerInput)
        composerRow.addView(micBtn)
        composerRow.addView(sendBtn)
        composerCard.addView(composerRow)

        root.addView(composerCard)
        root.addView(UiStyle.spacer(this, 22))

        // 5. Recent Captures Outbox Section
        outboxHeaderRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val recentHeading = TextView(this).apply {
            text = "Recent Captures"
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        clearSyncedBtn = TextView(this).apply {
            text = "Clear synced"
            setTextColor(UiStyle.INK_SECONDARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            visibility = View.GONE
            setOnClickListener {
                OutboxDb.get(this@MainActivity).clearSynced()
                renderOutbox()
            }
        }
        outboxHeaderRow.addView(recentHeading)
        outboxHeaderRow.addView(clearSyncedBtn)
        root.addView(outboxHeaderRow)
        root.addView(UiStyle.spacer(this, 10))

        outboxContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        root.addView(outboxContainer)

        scroll.addView(root)
        setContentView(scroll)
    }

    private fun buildActionTile(
        titleText: String,
        subtitleText: String,
        fillColor: Int,
        titleColor: Int,
        subtitleColor: Int,
        onClick: () -> Unit,
    ): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.BOTTOM
            background = UiStyle.roundedBg(this@MainActivity, fillColor, 24)
            setPadding(
                UiStyle.dp(this@MainActivity, 18),
                UiStyle.dp(this@MainActivity, 16),
                UiStyle.dp(this@MainActivity, 18),
                UiStyle.dp(this@MainActivity, 16),
            )
            addView(
                TextView(this@MainActivity).apply {
                    text = titleText
                    setTextColor(titleColor)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
                    typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
                },
            )
            addView(
                TextView(this@MainActivity).apply {
                    text = subtitleText
                    setTextColor(subtitleColor)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                },
            )
            setOnClickListener { onClick() }
        }
    }

    private fun initVoice() {
        voiceHelper = VoiceCaptureHelper(
            context = this,
            onStateChanged = { active, label ->
                runOnUiThread {
                    voiceStatusStrip.visibility = if (active) View.VISIBLE else View.GONE
                    voiceStatusText.text = label
                    micBtn.text = if (active) "Stop" else "Voice"
                    micBtn.background = UiStyle.pillBg(
                        this,
                        if (active) UiStyle.ALERT_CONTAINER else UiStyle.SURFACE_WHITE,
                    )
                    micBtn.setTextColor(if (active) UiStyle.ALERT_TEXT else UiStyle.INK_PRIMARY)
                }
            },
            onTranscript = { text, _ ->
                runOnUiThread {
                    composerInput.setText(text)
                    composerInput.setSelection(text.length)
                }
            },
            onAudioClipReady = { clip ->
                runOnUiThread {
                    OutboxDb.get(this).enqueue(
                        kind = CaptureKind.AUDIO,
                        previewSummary = "Voice memo (${clip.name})",
                        accountHint = selectedAccount,
                        attachmentPath = clip.absolutePath,
                        attachmentMime = "audio/mp4",
                        attachmentName = clip.name,
                    )
                    DriveSyncWorker.enqueueNow(this)
                    renderOutbox()
                    Toast.makeText(this, "Voice clip queued for Google Drive", Toast.LENGTH_SHORT).show()
                }
            },
            onError = { msg ->
                runOnUiThread {
                    Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
                }
            },
        )
    }

    private fun onCameraPressed() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            launchCamera()
        } else {
            requestCameraPerm.launch(Manifest.permission.CAMERA)
        }
    }

    private fun launchCamera() {
        val photoFile = File(MediaUtils.cameraCacheDir(this), "cam_${UUID.randomUUID()}.jpg")
        pendingCameraFile = photoFile
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", photoFile)
        takePhotoLauncher.launch(uri)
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

    private fun submitTextCapture() {
        voiceHelper?.stop()
        val raw = composerInput.text.toString().trim()
        if (raw.isEmpty()) return

        OutboxDb.get(this).enqueue(
            kind = CaptureKind.TEXT,
            previewSummary = raw,
            accountHint = selectedAccount,
            noteText = raw,
        )
        composerInput.setText("")
        DriveSyncWorker.enqueueNow(this)
        renderOutbox()
    }

    private fun openSettings() {
        startActivity(Intent(this, CompanionSettingsActivity::class.java))
    }

    private fun refreshUi() {
        renderSyncPill()
        renderBalanceCard()
        renderOutbox()
    }

    private fun renderSyncPill() {
        val email = CompanionPrefs.getDriveAccountEmail(this)
        val pendingCount = OutboxDb.get(this).listPendingAndFailed().size
        when {
            email == null -> {
                syncStatusPill.text = "Connect Drive"
                syncStatusPill.setTextColor(UiStyle.TRIAGE_TEXT)
                syncStatusPill.background = UiStyle.pillBg(this, UiStyle.TRIAGE_CONTAINER)
            }
            pendingCount > 0 -> {
                syncStatusPill.text = "$pendingCount queued"
                syncStatusPill.setTextColor(UiStyle.SKY_TEXT)
                syncStatusPill.background = UiStyle.pillBg(this, UiStyle.SKY_CONTAINER)
            }
            else -> {
                syncStatusPill.text = "Drive linked"
                syncStatusPill.setTextColor(UiStyle.SURPLUS_TEXT)
                syncStatusPill.background = UiStyle.pillBg(this, UiStyle.SURPLUS_CONTAINER)
            }
        }
    }

    private fun renderBalanceCard() {
        val meta = CompanionPrefs.getCachedMeta(this)
        val email = CompanionPrefs.getDriveAccountEmail(this)

        freshnessLabel.text = when {
            email == null -> "Connect Google Drive in Settings to load accounts"
            meta == null -> "Waiting for Desktop to write vault/meta.json"
            else -> formatFreshness(CompanionPrefs.getLastSyncMs(this))
        }

        revealBtn.text = if (balancesVisible) "Hide" else "Show"
        revealBtn.visibility = if (meta != null) View.VISIBLE else View.GONE

        if (meta != null && meta.visibleTotalInBase != null) {
            totalBalanceView.text = if (balancesVisible) {
                CurrencyFormatter.format(meta.visibleTotalInBase, meta.baseCurrency)
            } else {
                "••••• ${meta.baseCurrency}"
            }
            totalBalanceView.setTextColor(
                if (balancesVisible && meta.visibleTotalInBase < 0) UiStyle.ALERT_TEXT else UiStyle.INK_PRIMARY,
            )
            composerInput.hint = "12.50 coffee, 45 ${meta.baseCurrency} coop…"
        } else {
            totalBalanceView.text = "•••••"
            totalBalanceView.setTextColor(UiStyle.INK_PRIMARY)
        }

        accountPillsRow.removeAllViews()
        val accounts = meta?.visibleAccounts.orEmpty()
        for (acc in accounts) {
            val active = selectedAccount == acc.name
            val balanceText = if (acc.balance != null) {
                if (balancesVisible) " · ${CurrencyFormatter.format(acc.balance, acc.currency)}" else " · •••"
            } else {
                ""
            }
            val pill = TextView(this).apply {
                text = "${acc.name}$balanceText"
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
                setTextColor(if (active) UiStyle.SURFACE_WHITE else UiStyle.INK_PRIMARY)
                background = UiStyle.pillBg(this@MainActivity, if (active) UiStyle.INK_PRIMARY else UiStyle.SURFACE_WHITE)
                setPadding(
                    UiStyle.dp(this@MainActivity, 14),
                    UiStyle.dp(this@MainActivity, 8),
                    UiStyle.dp(this@MainActivity, 14),
                    UiStyle.dp(this@MainActivity, 8),
                )
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply {
                    marginEnd = UiStyle.dp(this@MainActivity, 8)
                }
                setOnClickListener {
                    selectedAccount = if (selectedAccount == acc.name) null else acc.name
                    renderBalanceCard()
                }
            }
            accountPillsRow.addView(pill)
        }

        if (!selectedAccount.isNullOrBlank()) {
            selectedAccountStrip.visibility = View.VISIBLE
            selectedAccountLabel.text = "Logging to $selectedAccount"
        } else {
            selectedAccountStrip.visibility = View.GONE
        }
    }

    private fun renderOutbox() {
        outboxContainer.removeAllViews()
        val items = OutboxDb.get(this).listRecent(25)
        val hasSynced = items.any { it.status == OutboxStatus.SYNCED }
        clearSyncedBtn.visibility = if (hasSynced) View.VISIBLE else View.GONE

        if (items.isEmpty()) {
            val empty = TextView(this).apply {
                text = "No captures yet. Bank notifications, shared PDFs/photos, voice notes, and text expenses appear here."
                setTextColor(UiStyle.INK_MUTED)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
                background = UiStyle.roundedBg(this@MainActivity, UiStyle.SURFACE_STONE, 20)
                setPadding(
                    UiStyle.dp(this@MainActivity, 16),
                    UiStyle.dp(this@MainActivity, 16),
                    UiStyle.dp(this@MainActivity, 16),
                    UiStyle.dp(this@MainActivity, 16),
                )
            }
            outboxContainer.addView(empty)
            return
        }

        for (item in items) {
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = UiStyle.roundedBg(this@MainActivity, UiStyle.SURFACE_STONE, 20)
                setPadding(
                    UiStyle.dp(this@MainActivity, 14),
                    UiStyle.dp(this@MainActivity, 12),
                    UiStyle.dp(this@MainActivity, 14),
                    UiStyle.dp(this@MainActivity, 12),
                )
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply {
                    bottomMargin = UiStyle.dp(this@MainActivity, 8)
                }
            }

            val topRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }
            val summary = TextView(this).apply {
                text = item.previewSummary
                setTextColor(UiStyle.INK_PRIMARY)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f)
                typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
                maxLines = 2
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                    marginEnd = UiStyle.dp(this@MainActivity, 8)
                }
            }

            val (badgeText, badgeFill, badgeInk) = when (item.status) {
                OutboxStatus.SYNCED -> Triple("In Drive", UiStyle.SURPLUS_CONTAINER, UiStyle.SURPLUS_TEXT)
                OutboxStatus.PENDING -> Triple("Queued", UiStyle.SKY_CONTAINER, UiStyle.SKY_TEXT)
                OutboxStatus.FAILED -> Triple("Retry", UiStyle.ALERT_CONTAINER, UiStyle.ALERT_TEXT)
            }
            val statusBadge = UiStyle.statusBadge(this, badgeText, badgeFill, badgeInk).apply {
                if (item.status == OutboxStatus.FAILED) {
                    setOnClickListener {
                        OutboxDb.get(this@MainActivity).resetToPending(item.id)
                        DriveSyncWorker.enqueueNow(this@MainActivity)
                        refreshUi()
                    }
                }
            }
            topRow.addView(summary)
            topRow.addView(statusBadge)
            card.addView(topRow)

            val metaParts = mutableListOf(item.kind.wireName.replaceFirstChar { it.uppercase() })
            if (!item.accountHint.isNullOrBlank()) metaParts.add(item.accountHint)
            if (!item.errorMessage.isNullOrBlank()) metaParts.add(item.errorMessage)

            val metaRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, UiStyle.dp(this@MainActivity, 6), 0, 0)
            }
            val metaView = TextView(this).apply {
                text = metaParts.joinToString(" · ")
                setTextColor(if (item.status == OutboxStatus.FAILED) UiStyle.ALERT_TEXT else UiStyle.INK_MUTED)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }
            val deleteBtn = TextView(this).apply {
                text = "Remove"
                setTextColor(UiStyle.INK_MUTED)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                setPadding(UiStyle.dp(this@MainActivity, 10), UiStyle.dp(this@MainActivity, 2), 0, UiStyle.dp(this@MainActivity, 2))
                setOnClickListener {
                    OutboxDb.get(this@MainActivity).delete(item.id)
                    refreshUi()
                }
            }
            metaRow.addView(metaView)
            metaRow.addView(deleteBtn)
            card.addView(metaRow)

            outboxContainer.addView(card)
        }
    }

    private fun formatFreshness(lastSyncMs: Long): String {
        if (lastSyncMs <= 0L) return "Synced"
        val diffSec = ((System.currentTimeMillis() - lastSyncMs) / 1000L).coerceAtLeast(0L)
        return when {
            diffSec < 60 -> "Updated just now"
            diffSec < 3600 -> "Updated ${diffSec / 60}m ago"
            diffSec < 86400 -> "Updated ${diffSec / 3600}h ago"
            else -> "Updated ${diffSec / 86400}d ago"
        }
    }
}
