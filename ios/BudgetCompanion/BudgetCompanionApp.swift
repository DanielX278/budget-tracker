import SwiftUI

@main
struct BudgetCompanionApp: App {
    @StateObject private var sync = SyncEngine.shared
    @Environment(\.scenePhase) private var scenePhase
    @State private var showOnboarding: Bool = false

    var body: some Scene {
        WindowGroup {
            Group {
                if showOnboarding {
                    OnboardingView(sync: sync) {
                        withAnimation(.easeOut(duration: 0.25)) {
                            showOnboarding = false
                        }
                    }
                } else {
                    HomeView(sync: sync)
                }
            }
            .preferredColorScheme(.light)
            .onAppear {
                sync.reloadFromDisk()
                showOnboarding = !sync.prefs.hasCompletedOnboarding && !sync.isAnyBridgeLinked
            }
            .onOpenURL { url in
                handleDeepLink(url)
            }
        }
        .onChange(of: scenePhase) { phase in
            if phase == .active {
                sync.reloadFromDisk()
                if sync.isAnyBridgeLinked {
                    Task { await sync.syncNow() }
                }
            }
        }
    }

    /// Supports `budgettracker://capture?text=...&account=...` and `budgettracker://pair?...`.
    private func handleDeepLink(_ url: URL) {
        guard url.scheme?.lowercased() == "budgettracker",
              let comps = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return
        }
        if url.host?.lowercased() == "pair", let payload = PairingQrPayload.parse(url.absoluteString) {
            if payload.mode == .gdrive {
                Task {
                    _ = await sync.connectGoogleDrive(expectedPairing: payload)
                    if sync.isAnyBridgeLinked {
                        sync.markOnboardingCompleted()
                        showOnboarding = false
                    }
                }
            } else {
                showOnboarding = true
            }
            return
        }
        let items = comps.queryItems ?? []
        let text = items.first(where: { $0.name == "text" })?.value?.trimmingCharacters(in: .whitespacesAndNewlines)
        let account = items.first(where: { $0.name == "account" })?.value?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let text, !text.isEmpty {
            let entry = OutboxItem(
                kind: .text,
                accountHint: account?.nilIfEmpty,
                noteText: text,
                previewSummary: text
            )
            sync.enqueue(entry)
        }
    }
}
