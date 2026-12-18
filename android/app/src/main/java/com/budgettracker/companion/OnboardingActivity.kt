package com.budgettracker.companion

import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.Scope
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import java.util.concurrent.Executors

/**
 * Calm 2-step first-run onboarding mirroring iOS OnboardingView 1:1:
 * Step 1: Pair with your computer (Scan QR code, with manual fallback & skip).
 * Step 2: Optional automatic payment capture (Notification access).
 */
class OnboardingActivity : ComponentActivity() {

    private val ioExecutor = Executors.newSingleThreadExecutor()

    private var step = 1
    private var pendingPairing: PairingQrPayload? = null
    private var isConnecting = false

    private lateinit var bannerFrame: FrameLayout
    private lateinit var bannerRibbon: FluxKnotRibbonView
    private lateinit var stepBadge: TextView
    private lateinit var headlineView: TextView
    private lateinit var bodyView: TextView
    private lateinit var errorBox: TextView
    private lateinit var primaryBtn: TextView
    private lateinit var secondaryBtn: TextView
    private lateinit var bottomLinksRow: LinearLayout
    private lateinit var manualLink: TextView
    private lateinit var skipLink: TextView

    private val googleSignInLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val task = GoogleSignIn.getSignedInAccountFromIntent(result.data)
        try {
            val account = task.getResult(ApiException::class.java)
            val email = account.email
            if (email.isNullOrBlank()) {
                isConnecting = false
                showError("Google Sign-In did not return an account. Please try again.")
                renderStep()
                return@registerForActivityResult
            }
            verifyAndCompletePairing(email)
        } catch (_: ApiException) {
            isConnecting = false
            showError("Could not complete Google Sign-In. Please try again.")
            renderStep()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildLayout()
        renderStep()
    }

    override fun onDestroy() {
        super.onDestroy()
        ioExecutor.shutdown()
    }

    private fun buildLayout() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(UiStyle.CANVAS_PORCELAIN)
            isFillViewport = true
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(
                UiStyle.dp(this@OnboardingActivity, 20),
                UiStyle.dp(this@OnboardingActivity, 24),
                UiStyle.dp(this@OnboardingActivity, 20),
                UiStyle.dp(this@OnboardingActivity, 28),
            )
        }

        bannerFrame = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                UiStyle.dp(this@OnboardingActivity, 180),
            )
            background = UiStyle.roundedBg(this@OnboardingActivity, UiStyle.SKY_CONTAINER, 30)
            clipToOutline = true
        }
        bannerRibbon = FluxKnotRibbonView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }
        bannerFrame.addView(bannerRibbon)
        root.addView(bannerFrame)
        root.addView(UiStyle.spacer(this, 28))

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(UiStyle.dp(this@OnboardingActivity, 4), 0, UiStyle.dp(this@OnboardingActivity, 4), 0)
        }

        stepBadge = UiStyle.statusBadge(this, "Step 1 of 2", UiStyle.SURFACE_STONE, UiStyle.INK_SECONDARY)
        content.addView(stepBadge)
        content.addView(UiStyle.spacer(this, 16))

        headlineView = TextView(this).apply {
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 28f)
            typeface = UiStyle.manropeBold(this@OnboardingActivity)
        }
        content.addView(headlineView)
        content.addView(UiStyle.spacer(this, 10))

        bodyView = TextView(this).apply {
            setTextColor(UiStyle.INK_SECONDARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f)
            typeface = UiStyle.manropeRegular(this@OnboardingActivity)
            setLineSpacing(UiStyle.dp(this@OnboardingActivity, 3).toFloat(), 1f)
        }
        content.addView(bodyView)
        content.addView(UiStyle.spacer(this, 16))

        errorBox = TextView(this).apply {
            setTextColor(UiStyle.ALERT_TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
            typeface = UiStyle.manropeRegular(this@OnboardingActivity)
            background = UiStyle.roundedBg(this@OnboardingActivity, UiStyle.ALERT_CONTAINER, 16)
            setPadding(
                UiStyle.dp(this@OnboardingActivity, 14),
                UiStyle.dp(this@OnboardingActivity, 12),
                UiStyle.dp(this@OnboardingActivity, 14),
                UiStyle.dp(this@OnboardingActivity, 12),
            )
            visibility = View.GONE
        }
        content.addView(errorBox)
        content.addView(UiStyle.spacer(this, 18))

        primaryBtn = TextView(this).apply {
            gravity = Gravity.CENTER
            setTextColor(UiStyle.SURFACE_WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = UiStyle.manropeSemiBold(this@OnboardingActivity)
            background = UiStyle.pillBg(this@OnboardingActivity, UiStyle.INK_PRIMARY)
            setPadding(0, UiStyle.dp(this@OnboardingActivity, 15), 0, UiStyle.dp(this@OnboardingActivity, 15))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
        }
        content.addView(primaryBtn)
        content.addView(UiStyle.spacer(this, 12))

        secondaryBtn = TextView(this).apply {
            gravity = Gravity.CENTER
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            typeface = UiStyle.manropeSemiBold(this@OnboardingActivity)
            background = UiStyle.pillBg(this@OnboardingActivity, UiStyle.SURFACE_STONE)
            setPadding(0, UiStyle.dp(this@OnboardingActivity, 13), 0, UiStyle.dp(this@OnboardingActivity, 13))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
            visibility = View.GONE
        }
        content.addView(secondaryBtn)

        bottomLinksRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(
                UiStyle.dp(this@OnboardingActivity, 4),
                UiStyle.dp(this@OnboardingActivity, 6),
                UiStyle.dp(this@OnboardingActivity, 4),
                0,
            )
        }
        manualLink = TextView(this).apply {
            text = "Connect without QR"
            setTextColor(UiStyle.SKY_TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = UiStyle.manropeSemiBold(this@OnboardingActivity)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            setOnClickListener {
                pendingPairing = null
                launchGoogleSignIn()
            }
        }
        skipLink = TextView(this).apply {
            text = "Skip for now"
            setTextColor(UiStyle.INK_MUTED)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = UiStyle.manropeSemiBold(this@OnboardingActivity)
            setOnClickListener { finishOnboarding() }
        }
        bottomLinksRow.addView(manualLink)
        bottomLinksRow.addView(skipLink)
        content.addView(bottomLinksRow)

        root.addView(content)
        scroll.addView(root)
        setContentView(scroll)
    }

    private fun renderStep() {
        if (step == 1) {
            bannerFrame.background = UiStyle.roundedBg(this, UiStyle.SKY_CONTAINER, 30)
            bannerRibbon.setAtmosphere(AtmosphereTheme.OCEAN)
            stepBadge.text = "Step 1 of 2"
            stepBadge.setTextColor(UiStyle.INK_SECONDARY)
            stepBadge.background = UiStyle.pillBg(this, UiStyle.SURFACE_STONE)

            headlineView.text = "Pair with your computer"
            bodyView.text = "Open Budget Tracker on your computer, go to Settings → Sync, and scan the QR code."

            primaryBtn.text = if (isConnecting) "Connecting…" else "Scan QR code"
            primaryBtn.isEnabled = !isConnecting
            primaryBtn.setOnClickListener { startQrScan() }

            secondaryBtn.visibility = View.GONE
            bottomLinksRow.visibility = View.VISIBLE
        } else {
            bannerFrame.background = UiStyle.roundedBg(this, UiStyle.SURPLUS_CONTAINER, 30)
            bannerRibbon.setAtmosphere(AtmosphereTheme.SURPLUS)
            stepBadge.text = "Paired with ${CompanionPrefs.getPairedDesktopName(this)}"
            stepBadge.setTextColor(UiStyle.SURPLUS_TEXT)
            stepBadge.background = UiStyle.pillBg(this, UiStyle.SURPLUS_CONTAINER)

            headlineView.text = "Log card taps automatically"
            bodyView.text = "Allow notification access so Google Wallet and bank alerts are logged for you automatically."
            errorBox.visibility = View.GONE

            primaryBtn.text = "Turn on auto-capture"
            primaryBtn.isEnabled = true
            primaryBtn.setOnClickListener {
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            }

            secondaryBtn.text = "Done"
            secondaryBtn.visibility = View.VISIBLE
            secondaryBtn.setOnClickListener { finishOnboarding() }

            bottomLinksRow.visibility = View.GONE
        }
    }

    private fun showError(msg: String?) {
        if (msg.isNullOrBlank()) {
            errorBox.visibility = View.GONE
        } else {
            errorBox.text = msg
            errorBox.visibility = View.VISIBLE
        }
    }

    private fun startQrScan() {
        showError(null)
        val options = GmsBarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
            .enableAutoZoom()
            .build()
        GmsBarcodeScanning.getClient(this, options)
            .startScan()
            .addOnSuccessListener { barcode ->
                val raw = barcode.rawValue.orEmpty()
                handleScannedQr(raw)
            }
            .addOnFailureListener {
                showError("Could not open the QR scanner. You can still tap Connect without QR below.")
            }
    }

    private fun handleScannedQr(raw: String) {
        val payload = PairingQrPayload.parse(raw)
        if (payload == null) {
            showError("That doesn't look like a Budget Tracker pairing code. Scan the QR code in Settings → Sync on your computer.")
            return
        }
        if (payload.mode == "icloud") {
            showError("Your Mac is syncing with iCloud Drive, which Android can't open. Switch your Mac to Google Drive in Settings → Sync, then scan again.")
            return
        }
        pendingPairing = payload
        launchGoogleSignIn()
    }

    private fun launchGoogleSignIn() {
        isConnecting = true
        showError(null)
        renderStep()
        val gso = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestEmail()
            .requestScopes(Scope("https://www.googleapis.com/auth/drive.file"))
            .build()
        val client = GoogleSignIn.getClient(this, gso)
        googleSignInLauncher.launch(client.signInIntent)
    }

    private fun verifyAndCompletePairing(email: String) {
        val expected = pendingPairing
        CompanionPrefs.setDriveAccountEmail(this, email)
        ioExecutor.execute {
            val remoteMeta = try {
                DriveClient.fetchVaultMeta(this)
            } catch (_: Exception) {
                null
            }
            runOnUiThread {
                isConnecting = false
                if (expected != null && !remoteMeta?.vaultId.isNullOrBlank() && remoteMeta?.vaultId != expected.vaultId) {
                    CompanionPrefs.disconnectComputer(this)
                    val gso = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN).requestEmail().build()
                    GoogleSignIn.getClient(this, gso).signOut()
                    showError("We couldn't find ${expected.desktopLabel}'s folder in this Google account. Sign into the same Google account you used on your computer.")
                    renderStep()
                    return@runOnUiThread
                }

                val resolvedVaultId = expected?.vaultId ?: remoteMeta?.vaultId
                val resolvedName = remoteMeta?.desktopLabel ?: expected?.desktopLabel
                CompanionPrefs.setPairedVault(this, resolvedVaultId, resolvedName)
                DriveSyncWorker.enqueueNow(this)
                pendingPairing = null
                step = 2
                renderStep()
            }
        }
    }

    private fun finishOnboarding() {
        CompanionPrefs.setOnboardingCompleted(this, true)
        startActivity(Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        })
        finish()
    }
}
