import SwiftUI
import UniformTypeIdentifiers

struct HomeView: View {
    @ObservedObject var sync: SyncEngine
    @StateObject private var voice = VoiceCaptureManager()

    @State private var balancesVisible: Bool = false
    @State private var selectedAccount: String?
    @State private var composerText: String = ""
    @State private var showSettings: Bool = false
    @State private var showScanner: Bool = false
    @State private var showFileImporter: Bool = false
    @State private var activePreview: IdentifiablePreview?
    @State private var errorToast: String?

    struct IdentifiablePreview: Identifiable {
        let id = UUID()
        let payload: PreviewPayload
        let stagedFileName: String?
        let stagedMime: String?
        let displayName: String
        let kind: CaptureKind
        let plainText: String?
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                headerRow
                balanceHeroCard
                actionTilesRow
                composerCard
                outboxSection
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 32)
        }
        .background(CompanionColors.canvasPorcelain.ignoresSafeArea())
        .preferredColorScheme(.light)
        .sheet(isPresented: $showSettings) {
            SettingsView(sync: sync)
        }
        .sheet(isPresented: $showScanner) {
            ReceiptScannerView(
                onImageCaptured: { img in
                    showScanner = false
                    stageImageForPreview(img, name: "Receipt Photo")
                },
                onCancel: {
                    showScanner = false
                }
            )
            .ignoresSafeArea()
        }
        .fileImporter(
            isPresented: $showFileImporter,
            allowedContentTypes: [.pdf, .image, .plainText, .emailMessage],
            allowsMultipleSelection: false
        ) { result in
            handlePickedFile(result)
        }
        .fullScreenCover(item: $activePreview) { item in
            DocumentPreviewPanel(
                payload: item.payload,
                accounts: sync.meta?.visibleAccounts ?? [],
                initialAccount: selectedAccount,
                onCancel: {
                    if let fn = item.stagedFileName {
                        try? FileManager.default.removeItem(
                            at: SharedStore.shared.attachmentsDir.appendingPathComponent(fn)
                        )
                    }
                    activePreview = nil
                },
                onSend: { note, accountHint in
                    let effectiveNote: String? = (item.kind == .text)
                        ? (note ?? item.plainText)
                        : note
                    let summary = note
                        ?? (item.kind == .text ? String((item.plainText ?? item.displayName).prefix(80)) : item.displayName)

                    let outboxItem = OutboxItem(
                        kind: item.kind,
                        accountHint: accountHint,
                        noteText: effectiveNote,
                        attachmentFileName: item.stagedFileName,
                        attachmentMime: item.stagedMime,
                        attachmentDisplayName: item.displayName,
                        previewSummary: summary
                    )
                    sync.enqueue(outboxItem)
                    activePreview = nil
                }
            )
        }
        .onAppear {
            configureVoiceCallbacks()
            sync.reloadFromDisk()
            if sync.isAnyBridgeLinked {
                Task { await sync.syncNow() }
            }
        }
        .alert("Notice", isPresented: Binding(get: { errorToast != nil }, set: { if !$0 { errorToast = nil } })) {
            Button("OK", role: .cancel) { errorToast = nil }
        } message: {
            Text(errorToast ?? "")
        }
    }

    // MARK: - 1. Minimal Header

    private var headerRow: some View {
        HStack(spacing: 8) {
            Text("Quick Capture")
                .font(CompanionFonts.title(21))
                .foregroundColor(CompanionColors.inkPrimary)
                .tracking(-0.4)

            Spacer()

            Button {
                if !sync.isAnyBridgeLinked {
                    showSettings = true
                } else {
                    Task { await sync.syncNow() }
                }
            } label: {
                syncStatusBadge
            }

            Button {
                showSettings = true
            } label: {
                Text("Settings")
                    .font(CompanionFonts.semibold(13))
                    .foregroundColor(CompanionColors.inkPrimary)
                    .padding(.horizontal, 13)
                    .padding(.vertical, 8)
                    .background(Capsule().fill(CompanionColors.surfaceStone))
            }
        }
    }

    private var syncStatusBadge: some View {
        let (label, fill, ink): (String, Color, Color) = {
            if sync.isSyncing {
                return ("Syncing…", CompanionColors.oceanContainer, CompanionColors.oceanInk)
            }
            if !sync.isAnyBridgeLinked {
                return ("Not paired", CompanionColors.triageContainer, CompanionColors.triageInk)
            }
            if sync.pendingCount > 0 {
                return ("\(sync.pendingCount) waiting", CompanionColors.oceanContainer, CompanionColors.oceanInk)
            }
            return ("Synced", CompanionColors.surplusContainer, CompanionColors.surplusInk)
        }()
        return PillBadge(label, fill: fill, ink: ink)
    }

    // MARK: - 2. Adaptive Atmosphere Balance Hero Card + Flux Knot Ribbon

    private var balanceHeroCard: some View {
        let atmosphere = sync.activeAtmosphere
        let meta = sync.meta

        return ZStack(alignment: .topTrailing) {
            RoundedRectangle(cornerRadius: 28, style: .continuous)
                .fill(atmosphere.container)

            FluxKnotRibbonView(atmosphere: atmosphere)
                .frame(width: 184, height: 86)
                .padding(.top, 6)
                .padding(.trailing, 6)

            VStack(alignment: .leading, spacing: 0) {
                if !sync.isAnyBridgeLinked {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Not paired yet")
                            .font(CompanionFonts.title(19))
                            .foregroundColor(CompanionColors.inkPrimary)
                        Text("Pair with your computer to see your balance and send expenses automatically.")
                            .font(CompanionFonts.body(13.5))
                            .foregroundColor(CompanionColors.inkSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                        Button {
                            showSettings = true
                        } label: {
                            Text("Pair computer")
                                .font(CompanionFonts.semibold(13.5))
                                .foregroundColor(CompanionColors.surfaceElevated)
                                .padding(.horizontal, 16)
                                .padding(.vertical, 9)
                                .background(Capsule().fill(CompanionColors.inkPrimary))
                        }
                        .padding(.top, 2)
                    }
                } else {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Remaining balance")
                                .font(CompanionFonts.semibold(12.5))
                                .foregroundColor(atmosphere.labelInk)

                            Text(freshnessSubtitle)
                                .font(CompanionFonts.body(12))
                                .monospacedDigit()
                                .foregroundColor(CompanionColors.inkSecondary)
                        }
                        Spacer()

                        if meta != nil {
                            Button {
                                balancesVisible.toggle()
                            } label: {
                                Text(balancesVisible ? "Hide" : "Show")
                                    .font(CompanionFonts.semibold(12.5))
                                    .foregroundColor(CompanionColors.inkPrimary)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 6)
                                    .background(Capsule().fill(CompanionColors.surfaceElevated))
                            }
                        }
                    }

                    Button {
                        balancesVisible.toggle()
                    } label: {
                        Text(balanceDisplayText)
                            .font(CompanionFonts.display(32))
                            .monospacedDigit()
                            .tracking(-0.8)
                            .foregroundColor(
                                balancesVisible && (meta?.visibleTotalInBase ?? 0) < 0
                                    ? CompanionColors.alertInk
                                    : CompanionColors.inkPrimary
                            )
                            .padding(.top, 10)
                            .padding(.bottom, 14)
                    }
                    .buttonStyle(.plain)

                    if let accounts = meta?.visibleAccounts, !accounts.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(accounts) { acc in
                                    let active = selectedAccount == acc.name
                                    let amountStr: String = {
                                        guard let bal = acc.balance else { return "" }
                                        return balancesVisible
                                            ? " · \(CurrencyFormatter.format(bal, currency: acc.currency))"
                                            : " · •••"
                                    }()
                                    Button {
                                        selectedAccount = active ? nil : acc.name
                                    } label: {
                                        Text("\(acc.name)\(amountStr)")
                                            .font(CompanionFonts.semibold(12.5))
                                            .monospacedDigit()
                                            .foregroundColor(active ? CompanionColors.surfaceElevated : CompanionColors.inkPrimary)
                                            .padding(.horizontal, 14)
                                            .padding(.vertical, 8)
                                            .background(
                                                Capsule().fill(active ? CompanionColors.inkPrimary : CompanionColors.surfaceElevated)
                                            )
                                    }
                                }
                            }
                        }
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 18)
        }
        .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
    }

    private var freshnessSubtitle: String {
        if !sync.isAnyBridgeLinked {
            return "Pair your computer in Settings"
        }
        if sync.meta == nil {
            return "Open Budget Tracker on your computer to finish syncing"
        }
        let date = sync.prefs.lastSyncEpoch.map { Date(timeIntervalSince1970: $0) }
        return CurrencyFormatter.formatRelative(date)
    }

    private var balanceDisplayText: String {
        guard let meta = sync.meta, let total = meta.visibleTotalInBase else {
            return "•••••"
        }
        return balancesVisible
            ? CurrencyFormatter.format(total, currency: meta.baseCurrency)
            : "••••• \(meta.baseCurrency)"
    }

    // MARK: - 3. Two Hero Capture Action Tiles

    private var actionTilesRow: some View {
        HStack(spacing: 12) {
            Button {
                showScanner = true
            } label: {
                VStack(alignment: .leading, spacing: 3) {
                    Spacer()
                    Text("Snap receipt")
                        .font(CompanionFonts.title(16))
                        .foregroundColor(CompanionColors.surfaceElevated)
                    Text(ReceiptScannerView.supportsDocumentCamera ? "Scan with camera" : "Camera or photo")
                        .font(CompanionFonts.body(12.5))
                        .foregroundColor(CompanionColors.surfaceElevated.opacity(0.75))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .frame(height: 102)
                .padding(.horizontal, 18)
                .padding(.vertical, 14)
                .background(
                    RoundedRectangle(cornerRadius: 24, style: .continuous)
                        .fill(CompanionColors.inkPrimary)
                )
            }
            .buttonStyle(.plain)

            Button {
                showFileImporter = true
            } label: {
                VStack(alignment: .leading, spacing: 3) {
                    Spacer()
                    Text("Open file")
                        .font(CompanionFonts.title(16))
                        .foregroundColor(CompanionColors.inkPrimary)
                    Text("PDF, photo, email")
                        .font(CompanionFonts.body(12.5))
                        .foregroundColor(CompanionColors.inkSecondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .frame(height: 102)
                .padding(.horizontal, 18)
                .padding(.vertical, 14)
                .background(
                    RoundedRectangle(cornerRadius: 24, style: .continuous)
                        .fill(CompanionColors.surfaceStone)
                )
            }
            .buttonStyle(.plain)
        }
    }

    // MARK: - 4. Warm-Stone Text & Voice Composer

    private var composerCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let acc = selectedAccount {
                HStack {
                    Text("Adding to \(acc)")
                        .font(CompanionFonts.body(12))
                        .foregroundColor(CompanionColors.inkSecondary)
                    Spacer()
                    Button("Change") {
                        selectedAccount = nil
                    }
                    .font(CompanionFonts.semibold(12))
                    .foregroundColor(CompanionColors.oceanInk)
                }
                .padding(.horizontal, 4)
            }

            if voice.isRecording {
                HStack {
                    Text(voice.statusLabel)
                        .font(CompanionFonts.semibold(12.5))
                        .foregroundColor(CompanionColors.alertInk)
                    Spacer()
                    Button("Stop") { voice.stop() }
                        .font(CompanionFonts.semibold(12.5))
                        .foregroundColor(CompanionColors.alertInk)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .fill(CompanionColors.alertContainer)
                )
            }

            HStack(spacing: 8) {
                TextField(
                    "12.50 coffee, 45 \(sync.meta?.baseCurrency ?? "CHF") coop…",
                    text: $composerText
                )
                .font(CompanionFonts.body(15.5))
                .foregroundColor(CompanionColors.inkPrimary)
                .padding(.leading, 6)
                .submitLabel(.send)
                .onSubmit { submitTextCapture() }

                Button {
                    voice.toggle()
                } label: {
                    Text(voice.isRecording ? "Stop" : "Voice")
                        .font(CompanionFonts.semibold(13))
                        .foregroundColor(voice.isRecording ? CompanionColors.alertInk : CompanionColors.inkPrimary)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 9)
                        .background(
                            Capsule().fill(voice.isRecording ? CompanionColors.alertContainer : CompanionColors.surfaceElevated)
                        )
                }

                Button {
                    submitTextCapture()
                } label: {
                    Text("Log")
                        .font(CompanionFonts.semibold(13.5))
                        .foregroundColor(CompanionColors.surfaceElevated)
                        .padding(.horizontal, 15)
                        .padding(.vertical, 9)
                        .background(Capsule().fill(CompanionColors.inkPrimary))
                }
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .fill(CompanionColors.surfaceStone)
        )
    }

    // MARK: - 5. Recent Captures Outbox

    private var outboxSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Recent Captures")
                    .font(CompanionFonts.title(15.5))
                    .foregroundColor(CompanionColors.inkPrimary)
                Spacer()
                if sync.outbox.contains(where: { $0.status == .synced }) {
                    Button("Clear synced") {
                        sync.clearSynced()
                    }
                    .font(CompanionFonts.semibold(12.5))
                    .foregroundColor(CompanionColors.inkSecondary)
                }
            }
            .padding(.top, 8)

            if sync.outbox.isEmpty {
                Text("Nothing logged yet. Snap a receipt, share a PDF, or type an expense above.")
                    .font(CompanionFonts.body(13.5))
                    .foregroundColor(CompanionColors.inkMuted)
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .fill(CompanionColors.surfaceStone)
                    )
            } else {
                ForEach(sync.outbox.prefix(25)) { item in
                    outboxRow(item)
                }
            }
        }
    }

    private func outboxRow(_ item: OutboxItem) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top, spacing: 8) {
                Text(item.previewSummary)
                    .font(CompanionFonts.semibold(14))
                    .foregroundColor(CompanionColors.inkPrimary)
                    .lineLimit(2)
                Spacer()
                statusPill(for: item.status)
            }

            HStack(spacing: 8) {
                Text(item.kind.rawValue.uppercased())
                    .font(CompanionFonts.mono(11))
                    .foregroundColor(CompanionColors.inkMuted)

                if let acc = item.accountHint {
                    Text("· \(acc)")
                        .font(CompanionFonts.body(12))
                        .foregroundColor(CompanionColors.inkSecondary)
                }

                Spacer()

                if item.status == .failed {
                    Button("Retry") {
                        sync.requeue(id: item.id)
                    }
                    .font(CompanionFonts.semibold(12))
                    .foregroundColor(CompanionColors.oceanInk)
                }

                Button("Remove") {
                    sync.remove(id: item.id)
                }
                .font(CompanionFonts.semibold(12))
                .foregroundColor(CompanionColors.inkMuted)
            }

            if let err = item.errorMessage, item.status == .failed {
                Text(err)
                    .font(CompanionFonts.body(11.5))
                    .foregroundColor(CompanionColors.alertInk)
                    .lineLimit(2)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .fill(CompanionColors.surfaceStone)
        )
    }

    private func statusPill(for status: OutboxStatus) -> some View {
        switch status {
        case .synced:
            return PillBadge("Synced", fill: CompanionColors.surplusContainer, ink: CompanionColors.surplusInk)
        case .pending:
            return PillBadge("Waiting", fill: CompanionColors.oceanContainer, ink: CompanionColors.oceanInk)
        case .failed:
            return PillBadge("Failed", fill: CompanionColors.alertContainer, ink: CompanionColors.alertInk)
        }
    }

    // MARK: - Actions

    private func submitTextCapture() {
        voice.stop()
        let raw = composerText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return }
        let item = OutboxItem(
            kind: .text,
            accountHint: selectedAccount,
            noteText: raw,
            previewSummary: raw
        )
        sync.enqueue(item)
        composerText = ""
    }

    private func stageImageForPreview(_ image: UIImage, name: String) {
        do {
            let staged = try MediaProcessor.stageCompressedImage(image)
            activePreview = IdentifiablePreview(
                payload: .image(image: image, stagedFileName: staged.fileName, displayName: name),
                stagedFileName: staged.fileName,
                stagedMime: "image/jpeg",
                displayName: name,
                kind: .image,
                plainText: nil
            )
        } catch {
            errorToast = error.localizedDescription
        }
    }

    private func handlePickedFile(_ result: Result<[URL], Error>) {
        switch result {
        case .failure(let err):
            errorToast = err.localizedDescription
        case .success(let urls):
            guard let url = urls.first else { return }
            let ext = url.pathExtension.lowercased()
            let displayName = url.lastPathComponent
            do {
                if ext == "pdf" {
                    let staged = try MediaProcessor.stageFile(from: url, extension: "pdf")
                    activePreview = IdentifiablePreview(
                        payload: .pdf(url: staged.url, displayName: displayName),
                        stagedFileName: staged.fileName,
                        stagedMime: "application/pdf",
                        displayName: displayName,
                        kind: .file,
                        plainText: nil
                    )
                } else if ["jpg", "jpeg", "png", "heic", "webp"].contains(ext) {
                    let accessed = url.startAccessingSecurityScopedResource()
                    defer { if accessed { url.stopAccessingSecurityScopedResource() } }
                    let data = try Data(contentsOf: url)
                    if let img = UIImage(data: data) {
                        stageImageForPreview(img, name: displayName)
                    }
                } else {
                    let accessed = url.startAccessingSecurityScopedResource()
                    defer { if accessed { url.stopAccessingSecurityScopedResource() } }
                    let text = (try? String(contentsOf: url, encoding: .utf8)) ?? ""
                    activePreview = IdentifiablePreview(
                        payload: .text(content: text.isEmpty ? "(Empty file)" : text, displayName: displayName),
                        stagedFileName: nil,
                        stagedMime: nil,
                        displayName: displayName,
                        kind: .text,
                        plainText: text
                    )
                }
            } catch {
                errorToast = error.localizedDescription
            }
        }
    }

    private func configureVoiceCallbacks() {
        voice.onTranscriptUpdate = { text in
            composerText = text
        }
        voice.onAudioClipReady = { url in
            let item = OutboxItem(
                kind: .audio,
                accountHint: selectedAccount,
                attachmentFileName: url.lastPathComponent,
                attachmentMime: "audio/mp4",
                attachmentDisplayName: url.lastPathComponent,
                previewSummary: "Voice memo (\(url.lastPathComponent))"
            )
            sync.enqueue(item)
        }
        voice.onError = { msg in
            errorToast = msg
        }
    }
}
