import Foundation

// MARK: - Wire-Compatible Models (COMPANION_APP_SPEC.md)

public enum CaptureKind: String, Codable {
    case text
    case notification
    case image
    case file
    case audio
}

public enum OutboxStatus: String, Codable {
    case pending
    case synced
    case failed
}

public struct SyncedAccount: Codable, Identifiable, Equatable {
    public let id: String
    public let name: String
    public let currency: String
    public let balance: Double?
    public let balanceInBase: Double?
    public let excludeFromProjection: Bool

    enum CodingKeys: String, CodingKey {
        case id, name, currency, balance, balanceInBase, excludeFromProjection
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.id = try c.decodeIfPresent(String.self, forKey: .id) ?? UUID().uuidString
        self.name = try c.decodeIfPresent(String.self, forKey: .name) ?? "Account"
        self.currency = try c.decodeIfPresent(String.self, forKey: .currency) ?? "CHF"
        self.balance = try c.decodeIfPresent(Double.self, forKey: .balance)
        self.balanceInBase = try c.decodeIfPresent(Double.self, forKey: .balanceInBase)
        self.excludeFromProjection = try c.decodeIfPresent(Bool.self, forKey: .excludeFromProjection) ?? false
    }

    public init(
        id: String,
        name: String,
        currency: String,
        balance: Double?,
        balanceInBase: Double?,
        excludeFromProjection: Bool = false
    ) {
        self.id = id
        self.name = name
        self.currency = currency
        self.balance = balance
        self.balanceInBase = balanceInBase
        self.excludeFromProjection = excludeFromProjection
    }
}

public enum PairingSyncMode: String, Codable, Equatable {
    case icloud
    case gdrive
}

public struct PairingQrPayload: Equatable {
    public let vaultId: String
    public let mode: PairingSyncMode
    public let desktopLabel: String
    public let folderName: String

    public static func parse(_ raw: String) -> PairingQrPayload? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let lower = trimmed.lowercased()
        let isCustomScheme = lower.hasPrefix("budgettracker://pair")
        let isHttpCapture = (lower.hasPrefix("https://") || lower.hasPrefix("http://")) && lower.contains("capture.html")
        guard (isCustomScheme || isHttpCapture),
              let url = URL(string: trimmed),
              let comps = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return nil
        }
        let items = comps.queryItems ?? []
        guard let vaultId = items.first(where: { $0.name == "id" })?.value?.trimmingCharacters(in: .whitespacesAndNewlines),
              !vaultId.isEmpty,
              let modeRaw = items.first(where: { $0.name == "mode" })?.value?.trimmingCharacters(in: .whitespacesAndNewlines),
              let mode = PairingSyncMode(rawValue: modeRaw) else {
            return nil
        }
        let name = items.first(where: { $0.name == "name" })?.value?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty ?? "My Computer"
        let folder = items.first(where: { $0.name == "folder" })?.value?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty ?? "Budget Tracker"
        return PairingQrPayload(vaultId: vaultId, mode: mode, desktopLabel: name, folderName: folder)
    }
}

public struct SyncedVaultMeta: Codable, Equatable {
    public let schemaVersion: Int?
    public let vaultId: String?
    public let desktopLabel: String?
    public let updatedAt: String?
    public let baseCurrency: String
    public let visibleTotalInBase: Double?
    public let lastReconciliationAt: String?
    public let accounts: [SyncedAccount]

    public var visibleAccounts: [SyncedAccount] {
        accounts.filter { !$0.excludeFromProjection }
    }

    enum CodingKeys: String, CodingKey {
        case schemaVersion, vaultId, desktopLabel, updatedAt, baseCurrency, visibleTotalInBase, lastReconciliationAt, accounts
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.schemaVersion = try c.decodeIfPresent(Int.self, forKey: .schemaVersion)
        self.vaultId = try c.decodeIfPresent(String.self, forKey: .vaultId)
        self.desktopLabel = try c.decodeIfPresent(String.self, forKey: .desktopLabel)
        self.updatedAt = try c.decodeIfPresent(String.self, forKey: .updatedAt)
        self.baseCurrency = try c.decodeIfPresent(String.self, forKey: .baseCurrency) ?? "CHF"
        self.visibleTotalInBase = try c.decodeIfPresent(Double.self, forKey: .visibleTotalInBase)
        self.lastReconciliationAt = try c.decodeIfPresent(String.self, forKey: .lastReconciliationAt)
        self.accounts = try c.decodeIfPresent([SyncedAccount].self, forKey: .accounts) ?? []
    }

    public init(
        schemaVersion: Int? = 2,
        vaultId: String? = nil,
        desktopLabel: String? = nil,
        updatedAt: String? = nil,
        baseCurrency: String = "CHF",
        visibleTotalInBase: Double? = nil,
        lastReconciliationAt: String? = nil,
        accounts: [SyncedAccount] = []
    ) {
        self.schemaVersion = schemaVersion
        self.vaultId = vaultId
        self.desktopLabel = desktopLabel
        self.updatedAt = updatedAt
        self.baseCurrency = baseCurrency
        self.visibleTotalInBase = visibleTotalInBase
        self.lastReconciliationAt = lastReconciliationAt
        self.accounts = accounts
    }
}

public struct NotificationPayload: Codable, Equatable {
    public let source_os: String
    public let app: String
    public let title: String
    public let notification: String
    public let big_text: String?
    public let card: String?
    public let date: String

    public init(
        source_os: String = "ios",
        app: String,
        title: String,
        notification: String,
        big_text: String? = nil,
        card: String? = nil,
        date: String
    ) {
        self.source_os = source_os
        self.app = app
        self.title = title
        self.notification = notification
        self.big_text = big_text
        self.card = card
        self.date = date
    }
}

public struct OutboxItem: Codable, Identifiable, Equatable {
    public let id: String
    public let createdAt: String
    public let kind: CaptureKind
    public var accountHint: String?
    public var noteText: String?
    public var notificationPayload: NotificationPayload?
    public var attachmentFileName: String?
    public var attachmentMime: String?
    public var attachmentDisplayName: String?
    public var previewSummary: String
    public var status: OutboxStatus
    public var errorMessage: String?
    public var driveFileId: String?

    public init(
        id: String = "ios_\(UUID().uuidString.lowercased())",
        createdAt: String = ISO8601DateFormatter.fractional.string(from: Date()),
        kind: CaptureKind,
        accountHint: String? = nil,
        noteText: String? = nil,
        notificationPayload: NotificationPayload? = nil,
        attachmentFileName: String? = nil,
        attachmentMime: String? = nil,
        attachmentDisplayName: String? = nil,
        previewSummary: String,
        status: OutboxStatus = .pending,
        errorMessage: String? = nil,
        driveFileId: String? = nil
    ) {
        self.id = id
        self.createdAt = createdAt
        self.kind = kind
        self.accountHint = accountHint?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
        self.noteText = noteText?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
        self.notificationPayload = notificationPayload
        self.attachmentFileName = attachmentFileName
        self.attachmentMime = attachmentMime
        self.attachmentDisplayName = attachmentDisplayName
        self.previewSummary = previewSummary.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty ?? kind.rawValue
        self.status = status
        self.errorMessage = errorMessage
        self.driveFileId = driveFileId
    }

    /// Generates the canonical `capture_<YYYY-MM-DDTHH-MM-SS>_<shortId>.json` filename.
    public func wireFilename() -> String {
        let safeTs = createdAt
            .prefix(19)
            .replacingOccurrences(of: ":", with: "-")
        let shortId = String(id.replacingOccurrences(of: "ios_", with: "").prefix(8))
        return "capture_\(safeTs)_\(shortId).json"
    }

    /// Builds the exact `capture_envelope: 1` JSON payload expected by `resolveCompanionEnvelope()` on Desktop.
    public func buildEnvelopeData(attachmentsDir: URL, vaultId: String? = nil) throws -> Data {
        var obj: [String: Any] = [
            "capture_envelope": 1,
            "id": id,
            "createdAt": createdAt,
            "kind": kind.rawValue,
        ]
        if let vaultId, !vaultId.isEmpty {
            obj["vaultId"] = vaultId
        }
        if let accountHint, !accountHint.isEmpty {
            obj["accountHint"] = accountHint
        }
        if let noteText, !noteText.isEmpty {
            obj["noteText"] = noteText
        }

        switch kind {
        case .text:
            obj["text"] = noteText ?? previewSummary
        case .notification:
            if let notif = notificationPayload {
                var nObj: [String: Any] = [
                    "source_os": notif.source_os,
                    "app": notif.app,
                    "title": notif.title,
                    "notification": notif.notification,
                    "date": notif.date,
                ]
                if let big = notif.big_text, !big.isEmpty { nObj["big_text"] = big }
                if let card = notif.card, !card.isEmpty { nObj["card"] = card }
                obj["notification"] = nObj
            }
        case .image:
            if let fileName = attachmentFileName {
                let url = attachmentsDir.appendingPathComponent(fileName)
                let data = try Data(contentsOf: url)
                obj["imageBase64"] = data.base64EncodedString()
                obj["imageMimeType"] = attachmentMime ?? "image/jpeg"
                obj["fileName"] = attachmentDisplayName ?? fileName
            }
        case .file, .audio:
            if let fileName = attachmentFileName {
                let url = attachmentsDir.appendingPathComponent(fileName)
                let data = try Data(contentsOf: url)
                obj["fileBase64"] = data.base64EncodedString()
                obj["fileMimeType"] = attachmentMime ?? (kind == .audio ? "audio/mp4" : "application/pdf")
                obj["fileName"] = attachmentDisplayName ?? fileName
            }
        }

        return try JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys])
    }
}

public enum CurrencyFormatter {
    public static func format(_ amount: Double, currency: String) -> String {
        let nf = NumberFormatter()
        nf.numberStyle = .decimal
        nf.minimumFractionDigits = 2
        nf.maximumFractionDigits = 2
        nf.groupingSeparator = "'"
        let num = nf.string(from: NSNumber(value: amount)) ?? String(format: "%.2f", amount)
        return "\(num) \(currency)"
    }

    public static func formatRelative(_ date: Date?) -> String {
        guard let date else { return "Not synced yet" }
        let seconds = Int(Date().timeIntervalSince(date))
        if seconds < 45 { return "Updated just now" }
        let minutes = seconds / 60
        if minutes < 60 { return "Updated \(minutes)m ago" }
        let hours = minutes / 60
        if hours < 24 { return "Updated \(hours)h ago" }
        return "Updated \(hours / 24)d ago"
    }
}

public extension ISO8601DateFormatter {
    static let fractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
}

public extension String {
    var nilIfEmpty: String? {
        isEmpty ? nil : self
    }
}
