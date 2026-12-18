import AppIntents
import Foundation

/// Native App Intent invoked silently (`openAppWhenRun = false`) by:
/// **Apple Shortcuts → Automation → Transaction (Apple Wallet / Apple Pay)**.
/// Queues a `capture_envelope: 1` notification entry and uploads immediately to
/// Google Drive (and/or iCloud Drive folder) in the background with zero prompts.
@available(iOS 16.0, *)
struct LogPaymentIntent: AppIntent {
    static var title: LocalizedStringResource = "Log Payment in Quick Capture"
    static var description = IntentDescription(
        "Silently logs an Apple Pay or card payment to Budget Tracker's Google Drive / iCloud inbox."
    )
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Amount")
    var amount: String

    @Parameter(title: "Merchant")
    var merchant: String?

    @Parameter(title: "Card or Account")
    var card: String?

    @Parameter(title: "Currency", default: "CHF")
    var currency: String?

    @Parameter(title: "Note")
    var note: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Log \(\.$amount) at \(\.$merchant) on \(\.$card)") {
            \.$currency
            \.$note
        }
    }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let nowIso = ISO8601DateFormatter.fractional.string(from: Date())
        let cleanAmount = amount.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanMerchant = merchant?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty ?? "Apple Pay"
        let cleanCard = card?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
        let cleanCurrency = currency?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty ?? ""
        let amountWithCurrency = cleanCurrency.isEmpty || cleanAmount.uppercased().contains(cleanCurrency.uppercased())
            ? cleanAmount
            : "\(cleanAmount) \(cleanCurrency)"

        let notificationLine = "Paid \(amountWithCurrency) at \(cleanMerchant)" + (cleanCard.map { " with \($0)" } ?? "")
        let payload = NotificationPayload(
            source_os: "ios",
            app: "Apple Pay",
            title: cleanMerchant,
            notification: notificationLine,
            big_text: note?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty ?? notificationLine,
            card: cleanCard,
            date: nowIso
        )

        let item = OutboxItem(
            createdAt: nowIso,
            kind: .notification,
            accountHint: cleanCard,
            noteText: note?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
            notificationPayload: payload,
            previewSummary: "Apple Pay · \(amountWithCurrency) \(cleanMerchant)"
        )

        SharedStore.shared.enqueue(item)
        await SyncEngine.shared.syncNow()

        return .result(dialog: "Logged \(amountWithCurrency) at \(cleanMerchant)")
    }
}

/// Quick text capture intent for Siri, Action Button, or Lock Screen Shortcuts.
@available(iOS 16.0, *)
struct QuickCaptureIntent: AppIntent {
    static var title: LocalizedStringResource = "Quick Capture Expense"
    static var description = IntentDescription("Logs a shorthand expense note (e.g. '12.50 coffee') into Budget Tracker.")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Expense")
    var expenseText: String

    @Parameter(title: "Account")
    var account: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Log \(\.$expenseText) to \(\.$account)")
    }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let trimmed = expenseText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            return .result(dialog: "Nothing to log.")
        }
        let item = OutboxItem(
            kind: .text,
            accountHint: account?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
            noteText: trimmed,
            previewSummary: trimmed
        )
        SharedStore.shared.enqueue(item)
        await SyncEngine.shared.syncNow()
        return .result(dialog: "Queued '\(trimmed)' for Budget Tracker")
    }
}

@available(iOS 16.0, *)
struct BudgetCompanionShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: QuickCaptureIntent(),
            phrases: [
                "Log expense in \(.applicationName)",
                "Quick capture in \(.applicationName)"
            ],
            shortTitle: "Quick Capture",
            systemImageName: "plus.circle.fill"
        )
    }
}
