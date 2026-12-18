import Foundation

/// Optional iCloud Drive / Files folder sync bridge using security-scoped bookmarks.
/// Works 100% on a Free Apple ID (Personal Team) with zero paid iCloud entitlements:
/// users pick `iCloud Drive/Budget Tracker` once in the Files picker, and this bridge
/// reads `vault/meta.json` and writes `inbox/capture_*.json` directly into it.
public enum ICloudFolderBridge {
    public enum FolderError: LocalizedError {
        case notConfigured
        case bookmarkStale
        case accessDenied

        public var errorDescription: String? {
            switch self {
            case .notConfigured: return "No iCloud Drive folder linked."
            case .bookmarkStale: return "iCloud folder permission expired — re-pick in Settings."
            case .accessDenied: return "Could not access picked iCloud folder."
            }
        }
    }

    public static func savePickedFolder(_ url: URL) throws {
        let accessed = url.startAccessingSecurityScopedResource()
        defer { if accessed { url.stopAccessingSecurityScopedResource() } }

        let bookmark = try url.bookmarkData(
            options: .minimalBookmark,
            includingResourceValuesForKeys: nil,
            relativeTo: nil
        )
        SharedStore.shared.updatePrefs {
            $0.icloudFolderBookmark = bookmark
            $0.icloudFolderName = url.lastPathComponent
            $0.syncViaICloud = true
        }
    }

    public static func clearFolder() {
        SharedStore.shared.updatePrefs {
            $0.icloudFolderBookmark = nil
            $0.icloudFolderName = nil
            $0.syncViaICloud = false
        }
    }

    public static func writeInboxFile(filename: String, data: Data) throws {
        try withFolderAccess { rootUrl in
            let inboxDir = rootUrl.appendingPathComponent("inbox", isDirectory: true)
            try FileManager.default.createDirectory(at: inboxDir, withIntermediateDirectories: true)
            let dest = inboxDir.appendingPathComponent(filename)
            try data.write(to: dest, options: .atomic)
        }
    }

    public static func readVaultMeta() throws -> SyncedVaultMeta? {
        try withFolderAccess { rootUrl in
            let metaUrl = rootUrl
                .appendingPathComponent("vault", isDirectory: true)
                .appendingPathComponent("meta.json")
            guard FileManager.default.fileExists(atPath: metaUrl.path) else {
                return nil
            }
            let data = try Data(contentsOf: metaUrl)
            return try JSONDecoder().decode(SyncedVaultMeta.self, from: data)
        }
    }

    private static func withFolderAccess<T>(_ work: (URL) throws -> T) throws -> T {
        let prefs = SharedStore.shared.loadPrefs()
        guard let bookmark = prefs.icloudFolderBookmark else {
            throw FolderError.notConfigured
        }
        var isStale = false
        let url = try URL(
            resolvingBookmarkData: bookmark,
            options: [],
            relativeTo: nil,
            bookmarkDataIsStale: &isStale
        )
        if isStale {
            throw FolderError.bookmarkStale
        }
        guard url.startAccessingSecurityScopedResource() else {
            throw FolderError.accessDenied
        }
        defer { url.stopAccessingSecurityScopedResource() }
        return try work(url)
    }
}
