import Foundation

/// Shared persistence container for Main App, App Intents, and Share Extension.
/// Uses the App Group container when entitled (Simulator / Paid Apple Developer Team),
/// and gracefully falls back to the target's Documents directory when signed with a
/// Free Apple ID (Personal Team) without App Group entitlements.
public final class SharedStore {
    public static let shared = SharedStore()
    public static let appGroupId = "group.com.budgettracker.companion"

    private let queue = DispatchQueue(label: "com.budgettracker.companion.store", qos: .userInitiated)
    private let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.outputFormatting = [.prettyPrinted, .sortedKeys]
        return e
    }()
    private let decoder = JSONDecoder()

    public let rootDir: URL
    public let attachmentsDir: URL
    public let isUsingAppGroup: Bool

    private var outboxFile: URL { rootDir.appendingPathComponent("outbox.json") }
    private var metaFile: URL { rootDir.appendingPathComponent("cached_meta.json") }
    private var prefsFile: URL { rootDir.appendingPathComponent("prefs.json") }

    public struct Prefs: Codable {
        public var googleClientId: String = ""
        public var driveEmail: String?
        public var lastSyncEpoch: TimeInterval?
        public var icloudFolderBookmark: Data?
        public var icloudFolderName: String?
        public var syncViaDrive: Bool = true
        public var syncViaICloud: Bool = false
        public var pairedVaultId: String?
        public var pairedDesktopName: String?
        public var preferredSyncMode: String?
        public var hasCompletedOnboarding: Bool = false

        public init() {}

        enum CodingKeys: String, CodingKey {
            case googleClientId, driveEmail, lastSyncEpoch, icloudFolderBookmark, icloudFolderName
            case syncViaDrive, syncViaICloud, pairedVaultId, pairedDesktopName, preferredSyncMode, hasCompletedOnboarding
        }

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            googleClientId = try c.decodeIfPresent(String.self, forKey: .googleClientId) ?? ""
            driveEmail = try c.decodeIfPresent(String.self, forKey: .driveEmail)
            lastSyncEpoch = try c.decodeIfPresent(TimeInterval.self, forKey: .lastSyncEpoch)
            icloudFolderBookmark = try c.decodeIfPresent(Data.self, forKey: .icloudFolderBookmark)
            icloudFolderName = try c.decodeIfPresent(String.self, forKey: .icloudFolderName)
            syncViaDrive = try c.decodeIfPresent(Bool.self, forKey: .syncViaDrive) ?? true
            syncViaICloud = try c.decodeIfPresent(Bool.self, forKey: .syncViaICloud) ?? false
            pairedVaultId = try c.decodeIfPresent(String.self, forKey: .pairedVaultId)
            pairedDesktopName = try c.decodeIfPresent(String.self, forKey: .pairedDesktopName)
            preferredSyncMode = try c.decodeIfPresent(String.self, forKey: .preferredSyncMode)
            hasCompletedOnboarding = try c.decodeIfPresent(Bool.self, forKey: .hasCompletedOnboarding) ?? false
        }
    }

    private init() {
        let fm = FileManager.default
        if let groupUrl = fm.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroupId) {
            self.rootDir = groupUrl.appendingPathComponent("BudgetCompanion", isDirectory: true)
            self.isUsingAppGroup = true
        } else {
            let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first!
            self.rootDir = docs.appendingPathComponent("BudgetCompanion", isDirectory: true)
            self.isUsingAppGroup = false
        }
        self.attachmentsDir = rootDir.appendingPathComponent("attachments", isDirectory: true)
        try? fm.createDirectory(at: rootDir, withIntermediateDirectories: true)
        try? fm.createDirectory(at: attachmentsDir, withIntermediateDirectories: true)
    }

    // MARK: - Prefs

    public func loadPrefs() -> Prefs {
        queue.sync {
            guard let data = try? Data(contentsOf: prefsFile),
                  let prefs = try? decoder.decode(Prefs.self, from: data) else {
                return Prefs()
            }
            return prefs
        }
    }

    public func updatePrefs(_ mutate: (inout Prefs) -> Void) {
        queue.sync {
            var prefs: Prefs
            if let data = try? Data(contentsOf: prefsFile),
               let decoded = try? decoder.decode(Prefs.self, from: data) {
                prefs = decoded
            } else {
                prefs = Prefs()
            }
            mutate(&prefs)
            if let data = try? encoder.encode(prefs) {
                try? data.write(to: prefsFile, options: .atomic)
            }
        }
    }

    // MARK: - Cached Vault Meta

    public func loadCachedMeta() -> SyncedVaultMeta? {
        queue.sync {
            guard let data = try? Data(contentsOf: metaFile) else { return nil }
            return try? decoder.decode(SyncedVaultMeta.self, from: data)
        }
    }

    public func saveCachedMeta(_ meta: SyncedVaultMeta) {
        queue.sync {
            if let data = try? encoder.encode(meta) {
                try? data.write(to: metaFile, options: .atomic)
            }
        }
    }

    // MARK: - Outbox

    public func listOutbox() -> [OutboxItem] {
        queue.sync { readOutboxLocked() }
    }

    public func listPendingAndFailed() -> [OutboxItem] {
        queue.sync {
            readOutboxLocked()
                .filter { $0.status == .pending || $0.status == .failed }
                .sorted { $0.createdAt < $1.createdAt }
        }
    }

    @discardableResult
    public func enqueue(_ item: OutboxItem) -> OutboxItem {
        queue.sync {
            var items = readOutboxLocked()
            items.insert(item, at: 0)
            if items.count > 100 {
                items = Array(items.prefix(100))
            }
            writeOutboxLocked(items)
            return item
        }
    }

    public func markSynced(id: String, driveFileId: String?) {
        queue.sync {
            var items = readOutboxLocked()
            if let idx = items.firstIndex(where: { $0.id == id }) {
                let attachment = items[idx].attachmentFileName
                items[idx].status = .synced
                items[idx].errorMessage = nil
                items[idx].driveFileId = driveFileId
                items[idx].attachmentFileName = nil
                writeOutboxLocked(items)
                if let attachment {
                    try? FileManager.default.removeItem(at: attachmentsDir.appendingPathComponent(attachment))
                }
            }
        }
    }

    public func markFailed(id: String, error: String) {
        queue.sync {
            var items = readOutboxLocked()
            if let idx = items.firstIndex(where: { $0.id == id }) {
                items[idx].status = .failed
                items[idx].errorMessage = error
                writeOutboxLocked(items)
            }
        }
    }

    public func requeue(id: String) {
        queue.sync {
            var items = readOutboxLocked()
            if let idx = items.firstIndex(where: { $0.id == id }) {
                items[idx].status = .pending
                items[idx].errorMessage = nil
                writeOutboxLocked(items)
            }
        }
    }

    public func remove(id: String) {
        queue.sync {
            var items = readOutboxLocked()
            if let idx = items.firstIndex(where: { $0.id == id }) {
                if let attachment = items[idx].attachmentFileName {
                    try? FileManager.default.removeItem(at: attachmentsDir.appendingPathComponent(attachment))
                }
                items.remove(at: idx)
                writeOutboxLocked(items)
            }
        }
    }

    public func clearSynced() {
        queue.sync {
            let remaining = readOutboxLocked().filter { $0.status != .synced }
            writeOutboxLocked(remaining)
        }
    }

    private func readOutboxLocked() -> [OutboxItem] {
        guard let data = try? Data(contentsOf: outboxFile),
              let items = try? decoder.decode([OutboxItem].self, from: data) else {
            return []
        }
        return items
    }

    private func writeOutboxLocked(_ items: [OutboxItem]) {
        if let data = try? encoder.encode(items) {
            try? data.write(to: outboxFile, options: .atomic)
        }
    }
}
