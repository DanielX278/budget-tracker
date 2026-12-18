import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @ObservedObject var sync: SyncEngine
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL

    @State private var showQrScanner: Bool = false
    @State private var showFolderPicker: Bool = false
    @State private var showManualOptions: Bool = false
    @State private var pendingPairing: PairingQrPayload?
    @State private var isConnecting: Bool = false
    @State private var statusBanner: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    computerSyncCard
                    shortcutsCard

                    if let banner = statusBanner ?? sync.lastError {
                        Text(banner)
                            .font(CompanionFonts.body(13.5))
                            .foregroundColor(CompanionColors.alertInk)
                            .padding(14)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(
                                RoundedRectangle(cornerRadius: 16, style: .continuous)
                                    .fill(CompanionColors.alertContainer)
                            )
                    }
                }
                .padding(16)
            }
            .background(CompanionColors.canvasPorcelain.ignoresSafeArea())
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                        .font(CompanionFonts.semibold(15))
                        .foregroundColor(CompanionColors.inkPrimary)
                }
            }
            .fullScreenCover(isPresented: $showQrScanner) {
                QrScannerView(
                    onScanned: { code in
                        showQrScanner = false
                        handleScannedQr(code)
                    },
                    onCancel: {
                        showQrScanner = false
                    }
                )
            }
            .fileImporter(
                isPresented: $showFolderPicker,
                allowedContentTypes: [.folder],
                allowsMultipleSelection: false
            ) { result in
                handlePickedFolder(result)
            }
            .confirmationDialog("Connect manually", isPresented: $showManualOptions, titleVisibility: .visible) {
                Button("Pick iCloud Drive folder (Mac)") {
                    pendingPairing = nil
                    showFolderPicker = true
                }
                if GoogleDriveClient.shared.isConfigured {
                    Button("Sign in with Google Drive") {
                        pendingPairing = nil
                        connectDrive(expected: nil)
                    }
                }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("Choose the same sync option you connected on your computer.")
            }
        }
        .preferredColorScheme(.light)
    }

    // MARK: - 1. Unified Computer & Sync Card

    private var computerSyncCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text(sync.isAnyBridgeLinked ? "Paired with \(sync.pairedDesktopLabel)" : "Pair with your computer")
                    .font(CompanionFonts.title(17))
                    .foregroundColor(CompanionColors.oceanInk)
                Spacer()
                PillBadge(
                    sync.isAnyBridgeLinked ? "Connected" : "Not paired",
                    fill: sync.isAnyBridgeLinked ? CompanionColors.surplusContainer : CompanionColors.triageContainer,
                    ink: sync.isAnyBridgeLinked ? CompanionColors.surplusInk : CompanionColors.triageInk
                )
            }

            if sync.isAnyBridgeLinked {
                VStack(alignment: .leading, spacing: 4) {
                    Text(sync.activeSyncChannelLabel)
                        .font(CompanionFonts.semibold(13.5))
                        .foregroundColor(CompanionColors.inkPrimary)
                    if let epoch = sync.prefs.lastSyncEpoch {
                        Text(CurrencyFormatter.formatRelative(Date(timeIntervalSince1970: epoch)))
                            .font(CompanionFonts.body(12.5))
                            .foregroundColor(CompanionColors.inkSecondary)
                    }
                }

                HStack(spacing: 10) {
                    Button {
                        Task { await sync.syncNow() }
                    } label: {
                        Text(sync.isSyncing ? "Syncing…" : "Sync now")
                            .font(CompanionFonts.semibold(13.5))
                            .foregroundColor(CompanionColors.surfaceElevated)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 10)
                            .background(Capsule().fill(CompanionColors.inkPrimary))
                    }
                    .disabled(sync.isSyncing)

                    Button {
                        statusBanner = nil
                        showQrScanner = true
                    } label: {
                        Text("Switch computer")
                            .font(CompanionFonts.semibold(13.5))
                            .foregroundColor(CompanionColors.inkPrimary)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 10)
                            .background(Capsule().fill(CompanionColors.surfaceElevated))
                    }
                }

                HStack(spacing: 14) {
                    if sync.isICloudLinked {
                        Button {
                            pendingPairing = nil
                            showFolderPicker = true
                        } label: {
                            Text("Change folder")
                                .font(CompanionFonts.semibold(13))
                                .foregroundColor(CompanionColors.oceanInk)
                        }
                    }

                    Button {
                        sync.disconnectComputer()
                        statusBanner = nil
                    } label: {
                        Text("Disconnect")
                            .font(CompanionFonts.semibold(13))
                            .foregroundColor(CompanionColors.alertInk)
                    }
                }
                .padding(.top, 2)
            } else {
                Text("Open Budget Tracker on your computer, go to Settings → Sync, and scan the QR code once.")
                    .font(CompanionFonts.body(14))
                    .foregroundColor(CompanionColors.inkSecondary)

                HStack(spacing: 12) {
                    Button {
                        statusBanner = nil
                        showQrScanner = true
                    } label: {
                        Text(isConnecting ? "Connecting…" : "Scan QR code")
                            .font(CompanionFonts.semibold(14))
                            .foregroundColor(CompanionColors.surfaceElevated)
                            .padding(.horizontal, 18)
                            .padding(.vertical, 11)
                            .background(Capsule().fill(CompanionColors.inkPrimary))
                    }
                    .disabled(isConnecting)

                    Button {
                        showManualOptions = true
                    } label: {
                        Text("Connect manually")
                            .font(CompanionFonts.semibold(13.5))
                            .foregroundColor(CompanionColors.oceanInk)
                    }
                }
            }
        }
        .padding(20)
        .background(
            RoundedRectangle(cornerRadius: 28, style: .continuous)
                .fill(CompanionColors.oceanContainer)
        )
    }

    // MARK: - 2. Essential Apple Shortcuts Card (iOS Only)

    private var shortcutsCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Apple Shortcuts")
                .font(CompanionFonts.title(17))
                .foregroundColor(CompanionColors.surplusInk)

            Text("Add these shortcuts to log Apple Pay taps automatically or speak expenses to Siri.")
                .font(CompanionFonts.body(13.5))
                .foregroundColor(CompanionColors.inkSecondary)

            shortcutRow(
                title: "Apple Pay & Wallet",
                subtitle: "Logs card and Apple Pay payments without opening the app.",
                url: CompanionShortcuts.walletUrl
            )

            shortcutRow(
                title: "Voice with Siri",
                subtitle: "Ask Siri to log an expense by amount and note.",
                url: CompanionShortcuts.siriUrl
            )

            Text("Tip: After adding Apple Pay & Wallet, open Apple Shortcuts → Automation → Transaction, pick this shortcut, and turn on Run Immediately.")
                .font(CompanionFonts.body(12.5))
                .foregroundColor(CompanionColors.inkSecondary)
                .padding(.top, 2)
        }
        .padding(20)
        .background(
            RoundedRectangle(cornerRadius: 28, style: .continuous)
                .fill(CompanionColors.surplusContainer)
        )
    }

    private func shortcutRow(title: String, subtitle: String, url: URL) -> some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(CompanionFonts.semibold(14.5))
                    .foregroundColor(CompanionColors.inkPrimary)
                Text(subtitle)
                    .font(CompanionFonts.body(13))
                    .foregroundColor(CompanionColors.inkSecondary)
            }
            Spacer(minLength: 8)
            Button {
                openURL(url)
            } label: {
                Text("Get")
                    .font(CompanionFonts.semibold(13))
                    .foregroundColor(CompanionColors.surfaceElevated)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(Capsule().fill(CompanionColors.inkPrimary))
            }
        }
        .padding(14)
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(CompanionColors.surfaceElevated)
        )
    }

    // MARK: - Pairing Handlers

    private func handleScannedQr(_ raw: String) {
        guard let payload = PairingQrPayload.parse(raw) else {
            statusBanner = "That doesn't look like a Budget Tracker pairing code. Scan the QR code from Settings → Sync on your computer."
            return
        }
        pendingPairing = payload
        statusBanner = nil
        switch payload.mode {
        case .icloud:
            showFolderPicker = true
        case .gdrive:
            connectDrive(expected: payload)
        }
    }

    private func handlePickedFolder(_ result: Result<[URL], Error>) {
        switch result {
        case .success(let urls):
            guard let url = urls.first else { return }
            isConnecting = true
            statusBanner = nil
            Task {
                defer { isConnecting = false }
                if let err = await sync.connectICloudFolder(url, expectedPairing: pendingPairing) {
                    statusBanner = err
                } else {
                    pendingPairing = nil
                    sync.markOnboardingCompleted()
                }
            }
        case .failure:
            statusBanner = "Could not open that folder. Try picking your Budget Tracker folder again."
        }
    }

    private func connectDrive(expected: PairingQrPayload?) {
        isConnecting = true
        statusBanner = nil
        Task {
            defer { isConnecting = false }
            if let err = await sync.connectGoogleDrive(expectedPairing: expected) {
                statusBanner = err
            } else {
                pendingPairing = nil
                sync.markOnboardingCompleted()
            }
        }
    }
}
