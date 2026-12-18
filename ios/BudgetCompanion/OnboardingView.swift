import SwiftUI
import UniformTypeIdentifiers

enum CompanionShortcuts {
    static let walletUrl = URL(string: "https://www.icloud.com/shortcuts/bf3d2e0472ee4b1b8ddf97c764459ccc")!
    static let siriUrl = URL(string: "https://www.icloud.com/shortcuts/a283d6c418b742b28282f533070d888a")!
}

/// Calm 2-step first-run onboarding:
/// Step 1: Pair with your computer (Scan QR code, with manual fallback & skip).
/// Step 2: Optional automatic Apple Pay shortcut.
struct OnboardingView: View {
    @ObservedObject var sync: SyncEngine
    let onFinish: () -> Void

    @Environment(\.openURL) private var openURL

    @State private var step: Int = 1
    @State private var showQrScanner: Bool = false
    @State private var showFolderPicker: Bool = false
    @State private var showManualOptions: Bool = false
    @State private var pendingPairing: PairingQrPayload?
    @State private var isConnecting: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        ZStack {
            CompanionColors.canvasPorcelain.ignoresSafeArea()

            VStack(spacing: 0) {
                // Decorative Flux Knot banner
                ZStack {
                    RoundedRectangle(cornerRadius: 32, style: .continuous)
                        .fill(step == 1 ? CompanionColors.oceanContainer : CompanionColors.surplusContainer)
                        .frame(height: 180)
                    FluxKnotRibbonView(atmosphere: step == 1 ? .ocean : .surplus)
                        .frame(height: 180)
                        .clipShape(RoundedRectangle(cornerRadius: 32, style: .continuous))
                }
                .padding(.horizontal, 20)
                .padding(.top, 24)

                Spacer(minLength: 24)

                if step == 1 {
                    stepOneContent
                } else {
                    stepTwoContent
                }

                Spacer(minLength: 24)
            }
        }
        .preferredColorScheme(.light)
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
        .confirmationDialog("Connect without a QR code", isPresented: $showManualOptions, titleVisibility: .visible) {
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

    private var stepOneContent: some View {
        VStack(alignment: .leading, spacing: 18) {
            PillBadge("Step 1 of 2", fill: CompanionColors.surfaceStone, ink: CompanionColors.inkSecondary)

            Text("Pair with your computer")
                .font(CompanionFonts.display(30))
                .foregroundColor(CompanionColors.inkPrimary)
                .tracking(-0.6)

            Text("Open Budget Tracker on your computer, go to Settings → Sync, and scan the QR code.")
                .font(CompanionFonts.body(16))
                .foregroundColor(CompanionColors.inkSecondary)
                .fixedSize(horizontal: false, vertical: true)

            if let msg = errorMessage {
                Text(msg)
                    .font(CompanionFonts.body(13.5))
                    .foregroundColor(CompanionColors.alertInk)
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .fill(CompanionColors.alertContainer)
                    )
            }

            Button {
                errorMessage = nil
                showQrScanner = true
            } label: {
                Text(isConnecting ? "Connecting…" : "Scan QR code")
                    .font(CompanionFonts.semibold(16))
                    .foregroundColor(CompanionColors.surfaceElevated)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(Capsule().fill(CompanionColors.inkPrimary))
            }
            .disabled(isConnecting)
            .padding(.top, 6)

            HStack {
                Button {
                    showManualOptions = true
                } label: {
                    Text("Connect without QR")
                        .font(CompanionFonts.semibold(14))
                        .foregroundColor(CompanionColors.oceanInk)
                }

                Spacer()

                Button {
                    sync.markOnboardingCompleted()
                    onFinish()
                } label: {
                    Text("Skip for now")
                        .font(CompanionFonts.semibold(14))
                        .foregroundColor(CompanionColors.inkMuted)
                }
            }
            .padding(.horizontal, 4)
        }
        .padding(.horizontal, 24)
    }

    private var stepTwoContent: some View {
        VStack(alignment: .leading, spacing: 18) {
            PillBadge("Paired with \(sync.pairedDesktopLabel)", fill: CompanionColors.surplusContainer, ink: CompanionColors.surplusInk)

            Text("Log Apple Pay automatically")
                .font(CompanionFonts.display(28))
                .foregroundColor(CompanionColors.inkPrimary)
                .tracking(-0.6)

            Text("Add our Wallet shortcut so every Apple Pay tap is saved for you—no need to open the app.")
                .font(CompanionFonts.body(16))
                .foregroundColor(CompanionColors.inkSecondary)
                .fixedSize(horizontal: false, vertical: true)

            Text("After adding it, open Apple Shortcuts → Automation → Transaction, pick this shortcut, and turn on Run Immediately.")
                .font(CompanionFonts.body(13.5))
                .foregroundColor(CompanionColors.inkMuted)
                .fixedSize(horizontal: false, vertical: true)

            VStack(spacing: 10) {
                Button {
                    openURL(CompanionShortcuts.walletUrl)
                } label: {
                    Text("Get Wallet shortcut")
                        .font(CompanionFonts.semibold(16))
                        .foregroundColor(CompanionColors.surfaceElevated)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(Capsule().fill(CompanionColors.inkPrimary))
                }

                Button {
                    sync.markOnboardingCompleted()
                    onFinish()
                } label: {
                    Text("Done")
                        .font(CompanionFonts.semibold(15))
                        .foregroundColor(CompanionColors.inkPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(Capsule().fill(CompanionColors.surfaceStone))
                }
            }
            .padding(.top, 6)
        }
        .padding(.horizontal, 24)
    }

    private func handleScannedQr(_ raw: String) {
        guard let payload = PairingQrPayload.parse(raw) else {
            errorMessage = "That doesn't look like a Budget Tracker pairing code. Make sure you're scanning the QR code in Settings → Sync on your computer."
            return
        }
        pendingPairing = payload
        errorMessage = nil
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
            errorMessage = nil
            Task {
                defer { isConnecting = false }
                if let err = await sync.connectICloudFolder(url, expectedPairing: pendingPairing) {
                    errorMessage = err
                } else {
                    pendingPairing = nil
                    withAnimation(.easeOut(duration: 0.25)) { step = 2 }
                }
            }
        case .failure:
            errorMessage = "Could not open that folder. Try picking your Budget Tracker folder in iCloud Drive again."
        }
    }

    private func connectDrive(expected: PairingQrPayload?) {
        isConnecting = true
        errorMessage = nil
        Task {
            defer { isConnecting = false }
            if let err = await sync.connectGoogleDrive(expectedPairing: expected) {
                errorMessage = err
            } else {
                pendingPairing = nil
                withAnimation(.easeOut(duration: 0.25)) { step = 2 }
            }
        }
    }
}
