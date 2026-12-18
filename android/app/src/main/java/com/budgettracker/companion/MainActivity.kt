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
import android.widget.FrameLayout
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
    private lateinit var balanceHeroContainer: FrameLayout
    private lateinit var balanceHeroRibbon: FluxKnotRibbonView
    private lateinit var balanceHeading: TextView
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
        if (!CompanionPrefs.hasCompletedOnboarding(this) && CompanionPrefs.getDriveAccountEmail(this) == null) {
            startActivity(Intent(this, OnboardingActivity::class.java))
            finish()
            return
        }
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
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 21f)
            typeface = UiStyle.manropeBold(this@MainActivity)
            letterSpacing = -0.02f
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        syncStatusPill = TextView(this).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = UiStyle.manropeSemiBold(this@MainActivity)
            UiStyle.applyTabularNums(this)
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

        // 2. Adaptive Atmosphere Balance Hero Card (masked by default) with Flux Knot accent
        balanceHeroContainer = FrameLayout(this).apply {
            background = UiStyle.roundedBg(this@MainActivity, AtmosphereTheme.OCEAN.containerColor, 28)
            clipToOutline = true
        }

        balanceHeroRibbon = FluxKnotRibbonView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                UiStyle.dp(this@MainActivity, 180),
                UiStyle.dp(this@MainActivity, 84),
                Gravity.TOP or Gravity.END,
            ).apply {
                topMargin = UiStyle.dp(this@MainActivity, 6)
                marginEnd = UiStyle.dp(this@MainActivity, 6)
            }
        }
        balanceHeroContainer.addView(balanceHeroRibbon)

        val balanceCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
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
        balanceHeading = TextView(this).apply {
            text = "Remaining balance"
            setTextColor(AtmosphereTheme.OCEAN.labelInk)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = UiStyle.manropeSemiBold(this@MainActivity)
        }
        freshnessLabel = TextView(this).apply {
            setTextColor(UiStyle.INK_SECONDARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = UiStyle.manropeRegular(this@MainActivity)
            UiStyle.applyTabularNums(this)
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
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 32f)
            typeface = UiStyle.manropeBold(this@MainActivity)
            letterSpacing = -0.03f
            UiStyle.applyTabularNums(this)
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

        balanceHeroContainer.addView(balanceCard)
        root.addView(balanceHeroContainer)
        root.addView(UiStyle.spacer(this, 14))

        // 3. Two Hero Capture Buttons: Snap Receipt & Open Document
        val actionGrid = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }

        val cameraCard = buildActionTile(
            titleText = "Snap receipt",
            subtitleText = "Camera or photo",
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
            titleText = "Open file",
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
            text = "Change"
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
            typeface = UiStyle.manropeBold(this@MainActivity)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        clearSyncedBtn = TextView(this).apply {
            text = "Clear synced"
            setTextColor(UiStyle.INK_SECONDARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = UiStyle.manropeSemiBold(this@MainActivity)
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
                    typeface = UiStyle.manropeBold(this@MainActivity)
                },
            )
            addView(
                TextView(this@MainActivity).apply {
                    text = subtitleText
                    setTextColor(subtitleColor)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                    typeface = UiStyle.manropeRegular(this@MainActivity)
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
                    Toast.makeText(this, "Voice clip saved", Toast.LENGTH_SHORT).show()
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
                syncStatusPill.text = "Not paired"
                syncStatusPill.setTextColor(UiStyle.TRIAGE_TEXT)
                syncStatusPill.background = UiStyle.pillBg(this, UiStyle.TRIAGE_CONTAINER)
            }
            pendingCount > 0 -> {
                syncStatusPill.text = "$pendingCount waiting"
                syncStatusPill.setTextColor(UiStyle.SKY_TEXT)
                syncStatusPill.background = UiStyle.pillBg(this, UiStyle.SKY_CONTAINER)
            }
            else -> {
                syncStatusPill.text = "Synced"
                syncStatusPill.setTextColor(UiStyle.SURPLUS_TEXT)
                syncStatusPill.background = UiStyle.pillBg(this, UiStyle.SURPLUS_CONTAINER)
            }
        }
    }

    private fun renderBalanceCard() {
        val meta = CompanionPrefs.getCachedMeta(this)
        val email = CompanionPrefs.getDriveAccountEmail(this)
        val pendingItems = OutboxDb.get(this).listPendingAndFailed()
        val hasFailed = pendingItems.any { it.status == OutboxStatus.FAILED }

        val atmosphere = when {
            hasFailed || (meta?.visibleTotalInBase != null && meta.visibleTotalInBase < 0) -> AtmosphereTheme.ALERT
            email == null || pendingItems.isNotEmpty() -> AtmosphereTheme.TRIAGE
            meta?.visibleTotalInBase != null && meta.visibleTotalInBase > 0 -> AtmosphereTheme.OCEAN
            else -> AtmosphereTheme.SURPLUS
        }
        balanceHeroContainer.background = UiStyle.roundedBg(this, atmosphere.containerColor, 28)
        balanceHeroRibbon.setAtmosphere(atmosphere)
        balanceHeading.setTextColor(atmosphere.labelInk)

        balanceHeading.text = if (email == null) "Not paired yet" else "Remaining balance"
        freshnessLabel.text = when {
            email == null -> "Pair with your computer to see your balance and sync expenses automatically."
            meta == null -> "Open Budget Tracker on your computer to finish syncing"
            else -> formatFreshness(CompanionPrefs.getLastSyncMs(this))
        }

        revealBtn.text = if (email == null) "Pair computer" else if (balancesVisible) "Hide" else "Show"
        revealBtn.visibility = if (email == null || meta != null) View.VISIBLE else View.GONE
        revealBtn.setOnClickListener {
            if (email == null) {
                openSettings()
            } else {
                balancesVisible = !balancesVisible
                renderBalanceCard()
            }
        }

        if (email == null) {
            totalBalanceView.visibility = View.GONE
        } else {
            totalBalanceView.visibility = View.VISIBLE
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
                typeface = UiStyle.manropeSemiBold(this@MainActivity)
                UiStyle.applyTabularNums(this)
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
            selectedAccountLabel.text = "Adding to $selectedAccount"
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
                text = "Nothing logged yet. Snap a receipt, share a PDF, or type an expense above."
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
                OutboxStatus.SYNCED -> Triple("Synced", UiStyle.SURPLUS_CONTAINER, UiStyle.SURPLUS_TEXT)
                OutboxStatus.PENDING -> Triple("Waiting", UiStyle.SKY_CONTAINER, UiStyle.SKY_TEXT)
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
