package com.budgettracker.companion

import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.os.Bundle
import android.provider.Settings
import android.text.Editable
import android.text.TextWatcher
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.Scope
import java.util.concurrent.Executors

/**
 * Companion Settings:
 * 1. One-tap Google Drive sign-in (with copyable package + SHA-1 for GCP OAuth setup).
 * 2. NotificationListenerService permission status + per-app bank/Google Wallet toggles
 *    and optional per-app Budget Tracker account mapping.
 */
class CompanionSettingsActivity : ComponentActivity() {

    private data class InstalledAppEntry(
        val packageName: String,
        val label: String,
        val isFinanceHint: Boolean,
    )

    private val ioExecutor = Executors.newSingleThreadExecutor()

    private lateinit var driveStatusBadge: TextView
    private lateinit var driveAccountText: TextView
    private lateinit var driveActionRow: LinearLayout
    private lateinit var listenerBadge: TextView
    private lateinit var listenerActionBtn: TextView
    private lateinit var searchInput: EditText
    private lateinit var appsListContainer: LinearLayout

    private var allInstalledApps: List<InstalledAppEntry> = emptyList()
    private var currentFilter = ""

    private val googleSignInLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val task = GoogleSignIn.getSignedInAccountFromIntent(result.data)
        try {
            val account = task.getResult(ApiException::class.java)
            val email = account.email
            if (!email.isNullOrBlank()) {
                CompanionPrefs.setDriveAccountEmail(this, email)
                renderDriveCard()
                DriveSyncWorker.enqueueNow(this)
                Toast.makeText(this, "Connected to Google Drive ($email)", Toast.LENGTH_SHORT).show()
            } else {
                Toast.makeText(this, "No Google email returned", Toast.LENGTH_SHORT).show()
            }
        } catch (e: ApiException) {
            Toast.makeText(
                this,
                "Google Sign-In failed (code ${e.statusCode}). Check Android OAuth Client ID & SHA-1.",
                Toast.LENGTH_LONG,
            ).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildLayout()
        renderDriveCard()
        renderNotificationStatus()
        loadInstalledAppsAsync()
    }

    override fun onResume() {
        super.onResume()
        renderDriveCard()
        renderNotificationStatus()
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
                UiStyle.dp(this@CompanionSettingsActivity, 16),
                UiStyle.dp(this@CompanionSettingsActivity, 14),
                UiStyle.dp(this@CompanionSettingsActivity, 16),
                UiStyle.dp(this@CompanionSettingsActivity, 28),
            )
        }

        // Top Bar
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val backBtn = UiStyle.pillButton(
            this,
            "Back",
            fillColor = UiStyle.SURFACE_STONE,
            textColor = UiStyle.INK_PRIMARY,
            horizontalDp = 14,
            verticalDp = 8,
        ) { finish() }
        val title = TextView(this).apply {
            text = "Sync & Auto-Capture"
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = UiStyle.dp(this@CompanionSettingsActivity, 12)
            }
        }
        topBar.addView(backBtn)
        topBar.addView(title)
        root.addView(topBar)
        root.addView(UiStyle.spacer(this, 16))

        // Card 1: Google Drive Bridge
        val driveCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiStyle.roundedBg(this@CompanionSettingsActivity, UiStyle.SKY_CONTAINER, 26)
            setPadding(
                UiStyle.dp(this@CompanionSettingsActivity, 18),
                UiStyle.dp(this@CompanionSettingsActivity, 16),
                UiStyle.dp(this@CompanionSettingsActivity, 18),
                UiStyle.dp(this@CompanionSettingsActivity, 16),
            )
        }
        val driveHeader = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val driveTitle = TextView(this).apply {
            text = "Google Drive Bridge"
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        driveStatusBadge = UiStyle.statusBadge(this, "Not connected", UiStyle.SURFACE_WHITE, UiStyle.INK_SECONDARY)
        driveHeader.addView(driveTitle)
        driveHeader.addView(driveStatusBadge)
        driveCard.addView(driveHeader)

        driveAccountText = TextView(this).apply {
            setTextColor(UiStyle.SKY_TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setPadding(0, UiStyle.dp(this@CompanionSettingsActivity, 6), 0, UiStyle.dp(this@CompanionSettingsActivity, 12))
        }
        driveCard.addView(driveAccountText)

        driveActionRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        driveCard.addView(driveActionRow)
        driveCard.addView(UiStyle.spacer(this, 12))

        // Copyable SHA-1 & Package info for one-time GCP Android OAuth Client ID
        val sha1 = MediaUtils.getSigningSha1(this)
        val oauthHintBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiStyle.roundedBg(this@CompanionSettingsActivity, UiStyle.SURFACE_WHITE, 16)
            setPadding(
                UiStyle.dp(this@CompanionSettingsActivity, 12),
                UiStyle.dp(this@CompanionSettingsActivity, 10),
                UiStyle.dp(this@CompanionSettingsActivity, 12),
                UiStyle.dp(this@CompanionSettingsActivity, 10),
            )
        }
        oauthHintBox.addView(
            TextView(this).apply {
                text = "Google Cloud Android OAuth details"
                setTextColor(UiStyle.INK_PRIMARY)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            },
        )
        oauthHintBox.addView(
            TextView(this).apply {
                text = "Package: $packageName\nSHA-1: $sha1"
                setTextColor(UiStyle.INK_SECONDARY)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
                typeface = Typeface.MONOSPACE
                setPadding(0, UiStyle.dp(this@CompanionSettingsActivity, 4), 0, UiStyle.dp(this@CompanionSettingsActivity, 8))
            },
        )
        oauthHintBox.addView(
            UiStyle.pillButton(
                this,
                "Copy SHA-1",
                fillColor = UiStyle.SURFACE_STONE,
                textColor = UiStyle.INK_PRIMARY,
                horizontalDp = 12,
                verticalDp = 6,
            ) {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("SHA-1", sha1))
                Toast.makeText(this, "Copied SHA-1 fingerprint", Toast.LENGTH_SHORT).show()
            },
        )
        driveCard.addView(oauthHintBox)
        root.addView(driveCard)
        root.addView(UiStyle.spacer(this, 16))

        // Card 2: Notification Listener (Google Wallet & Bank Apps)
        val notifCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = UiStyle.roundedBg(this@CompanionSettingsActivity, UiStyle.SURFACE_STONE, 26)
            setPadding(
                UiStyle.dp(this@CompanionSettingsActivity, 18),
                UiStyle.dp(this@CompanionSettingsActivity, 16),
                UiStyle.dp(this@CompanionSettingsActivity, 18),
                UiStyle.dp(this@CompanionSettingsActivity, 16),
            )
        }
        val notifHeader = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val notifTitle = TextView(this).apply {
            text = "Bank & Wallet Auto-Capture"
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        listenerBadge = UiStyle.statusBadge(this, "Disabled", UiStyle.TRIAGE_CONTAINER, UiStyle.TRIAGE_TEXT)
        notifHeader.addView(notifTitle)
        notifHeader.addView(listenerBadge)
        notifCard.addView(notifHeader)

        notifCard.addView(
            TextView(this).apply {
                text = "Silently reads payment alerts from Google Wallet and your selected bank apps, ignoring OTP codes and promos."
                setTextColor(UiStyle.INK_SECONDARY)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                setPadding(0, UiStyle.dp(this@CompanionSettingsActivity, 6), 0, UiStyle.dp(this@CompanionSettingsActivity, 10))
            },
        )

        listenerActionBtn = UiStyle.pillButton(
            this,
            "Open Notification Access",
            fillColor = UiStyle.INK_PRIMARY,
            textColor = UiStyle.SURFACE_WHITE,
            horizontalDp = 16,
            verticalDp = 9,
        ) {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        notifCard.addView(listenerActionBtn)
        notifCard.addView(UiStyle.spacer(this, 14))

        searchInput = EditText(this).apply {
            hint = "Filter installed bank or payment apps…"
            setHintTextColor(UiStyle.INK_MUTED)
            setTextColor(UiStyle.INK_PRIMARY)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            background = UiStyle.roundedBg(this@CompanionSettingsActivity, UiStyle.SURFACE_WHITE, 14)
            setPadding(
                UiStyle.dp(this@CompanionSettingsActivity, 12),
                UiStyle.dp(this@CompanionSettingsActivity, 10),
                UiStyle.dp(this@CompanionSettingsActivity, 12),
                UiStyle.dp(this@CompanionSettingsActivity, 10),
            )
            addTextChangedListener(
                object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                        currentFilter = s?.toString()?.trim().orEmpty()
                        renderAppsList()
                    }
                    override fun afterTextChanged(s: Editable?) {}
                },
            )
        }
        notifCard.addView(searchInput)
        notifCard.addView(UiStyle.spacer(this, 10))

        appsListContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        notifCard.addView(appsListContainer)
        root.addView(notifCard)

        scroll.addView(root)
        setContentView(scroll)
    }

    private fun renderDriveCard() {
        val email = CompanionPrefs.getDriveAccountEmail(this)
        driveActionRow.removeAllViews()

        if (email != null) {
            driveStatusBadge.text = "Connected"
            driveStatusBadge.setTextColor(UiStyle.SURPLUS_TEXT)
            driveStatusBadge.background = UiStyle.pillBg(this, UiStyle.SURPLUS_CONTAINER)
            driveAccountText.text = "$email · Budget Tracker/inbox/"

            val syncNowBtn = UiStyle.pillButton(
                this,
                "Sync Now",
                fillColor = UiStyle.INK_PRIMARY,
                textColor = UiStyle.SURFACE_WHITE,
                horizontalDp = 16,
                verticalDp = 9,
            ) {
                DriveSyncWorker.enqueueNow(this)
                Toast.makeText(this, "Syncing accounts & outbox…", Toast.LENGTH_SHORT).show()
            }.apply {
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply {
                    marginEnd = UiStyle.dp(this@CompanionSettingsActivity, 8)
                }
            }
            val signOutBtn = UiStyle.pillButton(
                this,
                "Sign out",
                fillColor = UiStyle.SURFACE_WHITE,
                textColor = UiStyle.INK_PRIMARY,
                horizontalDp = 14,
                verticalDp = 9,
            ) {
                signOutGoogle()
            }
            driveActionRow.addView(syncNowBtn)
            driveActionRow.addView(signOutBtn)
        } else {
            driveStatusBadge.text = "Not connected"
            driveStatusBadge.setTextColor(UiStyle.TRIAGE_TEXT)
            driveStatusBadge.background = UiStyle.pillBg(this, UiStyle.TRIAGE_CONTAINER)
            driveAccountText.text = "Sign in with the same Google account used in Budget Tracker Web Settings."

            val signInBtn = UiStyle.pillButton(
                this,
                "Sign in with Google",
                fillColor = UiStyle.INK_PRIMARY,
                textColor = UiStyle.SURFACE_WHITE,
                horizontalDp = 18,
                verticalDp = 10,
            ) {
                launchGoogleSignIn()
            }
            driveActionRow.addView(signInBtn)
        }
    }

    private fun launchGoogleSignIn() {
        val gso = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestEmail()
            .requestScopes(Scope(DriveClient.DRIVE_FILE_SCOPE))
            .build()
        val client = GoogleSignIn.getClient(this, gso)
        googleSignInLauncher.launch(client.signInIntent)
    }

    private fun signOutGoogle() {
        val gso = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN).build()
        GoogleSignIn.getClient(this, gso).signOut().addOnCompleteListener {
            CompanionPrefs.setDriveAccountEmail(this, null)
            renderDriveCard()
            Toast.makeText(this, "Signed out of Google Drive", Toast.LENGTH_SHORT).show()
        }
    }

    private fun isNotificationAccessGranted(): Boolean {
        val flat = Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: return false
        return flat.contains(packageName)
    }

    private fun renderNotificationStatus() {
        val granted = isNotificationAccessGranted()
        if (granted) {
            listenerBadge.text = "Active"
            listenerBadge.setTextColor(UiStyle.SURPLUS_TEXT)
            listenerBadge.background = UiStyle.pillBg(this, UiStyle.SURPLUS_CONTAINER)
            listenerActionBtn.text = "Manage Access"
            listenerActionBtn.background = UiStyle.pillBg(this, UiStyle.SURFACE_WHITE)
            listenerActionBtn.setTextColor(UiStyle.INK_PRIMARY)
        } else {
            listenerBadge.text = "Off"
            listenerBadge.setTextColor(UiStyle.TRIAGE_TEXT)
            listenerBadge.background = UiStyle.pillBg(this, UiStyle.TRIAGE_CONTAINER)
            listenerActionBtn.text = "Enable Notification Access"
            listenerActionBtn.background = UiStyle.pillBg(this, UiStyle.INK_PRIMARY)
            listenerActionBtn.setTextColor(UiStyle.SURFACE_WHITE)
        }
    }

    private fun loadInstalledAppsAsync() {
        ioExecutor.execute {
            val pm = packageManager
            val mainIntent = Intent(Intent.ACTION_MAIN, null).addCategory(Intent.CATEGORY_LAUNCHER)
            val resolved = pm.queryIntentActivities(mainIntent, 0)
            val seen = mutableMapOf<String, InstalledAppEntry>()

            for (ri in resolved) {
                val pkg = ri.activityInfo?.packageName ?: continue
                if (pkg == packageName) continue
                val label = ri.loadLabel(pm)?.toString()?.trim().takeIf { !it.isNullOrBlank() } ?: pkg
                seen[pkg] = InstalledAppEntry(
                    packageName = pkg,
                    label = label,
                    isFinanceHint = NotificationFilter.isLikelyFinanceApp(pkg, label),
                )
            }

            // Ensure Google Wallet appears even if it has no launcher icon on some ROMs
            if (NotificationFilter.GOOGLE_WALLET_PACKAGE !in seen) {
                try {
                    val info = pm.getApplicationInfo(NotificationFilter.GOOGLE_WALLET_PACKAGE, 0)
                    val label = pm.getApplicationLabel(info).toString().ifBlank { "Google Wallet" }
                    seen[NotificationFilter.GOOGLE_WALLET_PACKAGE] = InstalledAppEntry(
                        packageName = NotificationFilter.GOOGLE_WALLET_PACKAGE,
                        label = label,
                        isFinanceHint = true,
                    )
                } catch (_: PackageManager.NameNotFoundException) {
                    // Not installed
                }
            }

            val watched = CompanionPrefs.getWatchedPackages(this)
            allInstalledApps = seen.values.sortedWith(
                compareByDescending<InstalledAppEntry> { it.packageName in watched }
                    .thenByDescending { it.isFinanceHint }
                    .thenBy { it.label.lowercase() },
            )
            runOnUiThread { renderAppsList() }
        }
    }

    private fun renderAppsList() {
        appsListContainer.removeAllViews()
        val watched = CompanionPrefs.getWatchedPackages(this)
        val accountMap = CompanionPrefs.getAppAccountMap(this)
        val accounts = CompanionPrefs.getCachedMeta(this)?.accounts.orEmpty()

        val filtered = if (currentFilter.isEmpty()) {
            allInstalledApps.take(40)
        } else {
            val q = currentFilter.lowercase()
            allInstalledApps.filter {
                it.label.lowercase().contains(q) || it.packageName.lowercase().contains(q)
            }.take(40)
        }

        if (filtered.isEmpty()) {
            appsListContainer.addView(
                TextView(this).apply {
                    text = if (allInstalledApps.isEmpty()) "Loading installed apps…" else "No matching apps"
                    setTextColor(UiStyle.INK_MUTED)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                    setPadding(UiStyle.dp(this@CompanionSettingsActivity, 4), UiStyle.dp(this@CompanionSettingsActivity, 8), 0, 0)
                },
            )
            return
        }

        for (app in filtered) {
            val enabled = app.packageName in watched
            val mappedAccount = accountMap[app.packageName]

            val row = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = UiStyle.roundedBg(this@CompanionSettingsActivity, UiStyle.SURFACE_WHITE, 16)
                setPadding(
                    UiStyle.dp(this@CompanionSettingsActivity, 14),
                    UiStyle.dp(this@CompanionSettingsActivity, 10),
                    UiStyle.dp(this@CompanionSettingsActivity, 12),
                    UiStyle.dp(this@CompanionSettingsActivity, 10),
                )
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply {
                    bottomMargin = UiStyle.dp(this@CompanionSettingsActivity, 8)
                }
            }

            val topLine = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }
            val labelCol = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }
            labelCol.addView(
                TextView(this).apply {
                    text = app.label
                    setTextColor(UiStyle.INK_PRIMARY)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f)
                    typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
                },
            )
            labelCol.addView(
                TextView(this).apply {
                    text = app.packageName
                    setTextColor(UiStyle.INK_MUTED)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
                },
            )

            val toggle = Switch(this).apply {
                isChecked = enabled
                setOnCheckedChangeListener { _, isChecked ->
                    CompanionPrefs.setPackageWatched(this@CompanionSettingsActivity, app.packageName, isChecked)
                    renderAppsList()
                }
            }
            topLine.addView(labelCol)
            topLine.addView(toggle)
            row.addView(topLine)

            if (enabled) {
                val mapChip = TextView(this).apply {
                    text = if (mappedAccount != null) "Account: $mappedAccount" else "Account: Auto-detect (tap to map)"
                    setTextColor(if (mappedAccount != null) UiStyle.SKY_TEXT else UiStyle.INK_SECONDARY)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                    typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
                    background = UiStyle.pillBg(
                        this@CompanionSettingsActivity,
                        if (mappedAccount != null) UiStyle.SKY_CONTAINER else UiStyle.SURFACE_STONE,
                    )
                    setPadding(
                        UiStyle.dp(this@CompanionSettingsActivity, 12),
                        UiStyle.dp(this@CompanionSettingsActivity, 5),
                        UiStyle.dp(this@CompanionSettingsActivity, 12),
                        UiStyle.dp(this@CompanionSettingsActivity, 5),
                    )
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.WRAP_CONTENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT,
                    ).apply {
                        topMargin = UiStyle.dp(this@CompanionSettingsActivity, 8)
                    }
                    setOnClickListener {
                        showAccountPickerDialog(app, accounts)
                    }
                }
                row.addView(mapChip)
            }

            appsListContainer.addView(row)
        }
    }

    private fun showAccountPickerDialog(app: InstalledAppEntry, accounts: List<AccountSummary>) {
        if (accounts.isEmpty()) {
            Toast.makeText(this, "Sync Google Drive first to load your Budget Tracker accounts", Toast.LENGTH_SHORT).show()
            return
        }
        val labels = arrayOf("Auto-detect") + accounts.map { "${it.name} (${it.currency})" }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Default account for ${app.label}")
            .setItems(labels) { _, which ->
                val chosen = if (which == 0) null else accounts[which - 1].name
                CompanionPrefs.setAccountForPackage(this, app.packageName, chosen)
                renderAppsList()
            }
            .show()
    }
}
