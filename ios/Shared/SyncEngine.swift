import Foundation
import SwiftUI

@MainActor
public final class SyncEngine: ObservableObject {
    public static let shared = SyncEngine()

    @Published public private(set) var meta: SyncedVaultMeta?
    @Published public private(set) var outbox: [OutboxItem] = []
    @Published public private(set) var prefs: SharedStore.Prefs
    @Published public private(set) var isSyncing: Bool = false
    @Published public private(set) var lastError: String?

    private init() {
        self.prefs = SharedStore.shared.loadPrefs()
        self.meta = SharedStore.shared.loadCachedMeta()
        self.outbox = SharedStore.shared.listOutbox()
    }

    public var isDriveLinked: Bool {
        prefs.driveEmail != nil && GoogleDriveClient.shared.loadTokens() != nil
    }

    public var isICloudLinked: Bool {
        prefs.syncViaICloud && prefs.icloudFolderBookmark != nil
    }

    public var isAnyBridgeLinked: Bool {
        isDriveLinked || isICloudLinked
    }

    public var pairedDesktopLabel: String {
        if let name = prefs.pairedDesktopName?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty {
            return name
        }
        if let metaName = meta?.desktopLabel?.trimmingCharacters(in: .whitespacesAndNewlines), !metaName.isEmpty {
            return metaName
        }
        return "your computer"
    }

    public var activeSyncChannelLabel: String {
        if isICloudLinked {
            return "iCloud Drive"
        }
        if isDriveLinked {
            if let email = prefs.driveEmail, !email.isEmpty {
                return "Google Drive · \(email)"
            }
            return "Google Drive"
        }
        return "Not connected"
    }

    public func markOnboardingCompleted() {
        SharedStore.shared.updatePrefs { $0.hasCompletedOnboarding = true }
        reloadFromDisk()
    }

    public func disconnectComputer() {
        GoogleDriveClient.shared.clearTokens()
        ICloudFolderBridge.clearFolder()
        SharedStore.shared.updatePrefs {
            $0.pairedVaultId = nil
            $0.pairedDesktopName = nil
            $0.preferredSyncMode = nil
            $0.lastSyncEpoch = nil
        }
        lastError = nil
        reloadFromDisk()
    }

    /// Completes pairing after the user picks an iCloud folder, optionally verifying against a scanned QR payload.
    public func connectICloudFolder(_ url: URL, expectedPairing: PairingQrPayload? = nil) async -> String? {
        do {
            try ICloudFolderBridge.savePickedFolder(url)
            let remoteMeta = try? ICloudFolderBridge.readVaultMeta()
            if let expected = expectedPairing {
                if let remoteId = remoteMeta?.vaultId, !remoteId.isEmpty, remoteId != expected.vaultId {
                    ICloudFolderBridge.clearFolder()
                    reloadFromDisk()
                    return "We couldn't find \(expected.desktopLabel)'s folder here. Pick the same Budget Tracker folder you chose on your computer."
                }
                SharedStore.shared.updatePrefs {
                    $0.pairedVaultId = expected.vaultId
                    $0.pairedDesktopName = remoteMeta?.desktopLabel ?? expected.desktopLabel
                    $0.preferredSyncMode = PairingSyncMode.icloud.rawValue
                }
            } else if let remoteMeta {
                SharedStore.shared.updatePrefs {
                    if let vid = remoteMeta.vaultId, !vid.isEmpty { $0.pairedVaultId = vid }
                    if let lbl = remoteMeta.desktopLabel, !lbl.isEmpty { $0.pairedDesktopName = lbl }
                    $0.preferredSyncMode = PairingSyncMode.icloud.rawValue
                }
            }
            reloadFromDisk()
            await syncNow()
            return nil
        } catch {
            return "Could not open that folder. Please try picking your Budget Tracker folder again."
        }
    }

    #if !APP_EXTENSION
    /// Completes pairing via 1-tap Google Drive Sign-In, optionally verifying against a scanned QR payload.
    public func connectGoogleDrive(expectedPairing: PairingQrPayload? = nil) async -> String? {
        do {
            _ = try await GoogleDriveClient.shared.signIn()
            let token = try await GoogleDriveClient.shared.validAccessToken()
            let folders = try await GoogleDriveClient.shared.ensureFolders(token: token)
            let remoteMeta = try? await GoogleDriveClient.shared.downloadVaultMeta(folders: folders, token: token)

            if let expected = expectedPairing {
                if let remoteId = remoteMeta?.vaultId, !remoteId.isEmpty, remoteId != expected.vaultId {
                    GoogleDriveClient.shared.clearTokens()
                    reloadFromDisk()
                    return "We couldn't find \(expected.desktopLabel)'s folder in this Google account. Sign into the same Google account you used on your computer."
                }
                SharedStore.shared.updatePrefs {
                    $0.pairedVaultId = expected.vaultId
                    $0.pairedDesktopName = remoteMeta?.desktopLabel ?? expected.desktopLabel
                    $0.preferredSyncMode = PairingSyncMode.gdrive.rawValue
                }
            } else if let remoteMeta {
                SharedStore.shared.updatePrefs {
                    if let vid = remoteMeta.vaultId, !vid.isEmpty { $0.pairedVaultId = vid }
                    if let lbl = remoteMeta.desktopLabel, !lbl.isEmpty { $0.pairedDesktopName = lbl }
                    $0.preferredSyncMode = PairingSyncMode.gdrive.rawValue
                }
            }
            reloadFromDisk()
            await syncNow()
            return nil
        } catch {
            return error.localizedDescription
        }
    }
    #endif

    public var pendingCount: Int {
        outbox.filter { $0.status == .pending || $0.status == .failed }.count
    }

    public var hasFailedItems: Bool {
        outbox.contains { $0.status == .failed }
    }

    public var activeAtmosphere: AtmosphereTheme {
        if hasFailedItems || (meta?.visibleTotalInBase ?? 0) < 0 {
            return .alert
        }
        if !isAnyBridgeLinked || pendingCount > 0 {
            return .triage
        }
        if (meta?.visibleTotalInBase ?? 0) > 0 {
            return .ocean
        }
        return .surplus
    }

    public func reloadFromDisk() {
        prefs = SharedStore.shared.loadPrefs()
        meta = SharedStore.shared.loadCachedMeta()
        outbox = SharedStore.shared.listOutbox()
    }

    @discardableResult
    public func enqueue(_ item: OutboxItem, autoSync: Bool = true) -> OutboxItem {
        let saved = SharedStore.shared.enqueue(item)
        reloadFromDisk()
        if autoSync {
            Task { await syncNow() }
        }
        return saved
    }

    public func requeue(id: String) {
        SharedStore.shared.requeue(id: id)
        reloadFromDisk()
        Task { await syncNow() }
    }

    public func remove(id: String) {
        SharedStore.shared.remove(id: id)
        reloadFromDisk()
    }

    public func clearSynced() {
        SharedStore.shared.clearSynced()
        reloadFromDisk()
    }

    public func syncNow() async {
        guard !isSyncing else { return }
        reloadFromDisk()
        guard isAnyBridgeLinked else { return }

        isSyncing = true
        lastError = nil
        defer {
            isSyncing = false
            reloadFromDisk()
        }

        let pending = SharedStore.shared.listPendingAndFailed()

        // 1. Google Drive Sync (Primary — works with GitHub Pages on any browser)
        var driveFolders: GoogleDriveClient.DriveFolders?
        var driveToken: String?
        if isDriveLinked {
            do {
                let token = try await GoogleDriveClient.shared.validAccessToken()
                let folders = try await GoogleDriveClient.shared.ensureFolders(token: token)
                driveToken = token
                driveFolders = folders
                if let remoteMeta = try await GoogleDriveClient.shared.downloadVaultMeta(folders: folders, token: token) {
                    SharedStore.shared.saveCachedMeta(remoteMeta)
                }
            } catch {
                lastError = error.localizedDescription
            }
        }

        // 2. Optional iCloud Drive Folder Sync (macOS Chrome Vault bridge)
        if isICloudLinked {
            if let localMeta = try? ICloudFolderBridge.readVaultMeta() {
                SharedStore.shared.saveCachedMeta(localMeta)
            }
        }

        // 3. Flush pending outbox items to active bridge(s)
        let activeVaultId = prefs.pairedVaultId ?? meta?.vaultId
        for item in pending {
            do {
                let envelopeData = try item.buildEnvelopeData(
                    attachmentsDir: SharedStore.shared.attachmentsDir,
                    vaultId: activeVaultId
                )
                let filename = item.wireFilename()
                var uploadedDriveId: String?
                var didWriteAny = false

                if let token = driveToken, let folders = driveFolders {
                    uploadedDriveId = try await GoogleDriveClient.shared.uploadInboxJson(
                        filename: filename,
                        jsonData: envelopeData,
                        folders: folders,
                        token: token
                    )
                    didWriteAny = true
                }

                if isICloudLinked {
                    try ICloudFolderBridge.writeInboxFile(filename: filename, data: envelopeData)
                    didWriteAny = true
                }

                if didWriteAny {
                    SharedStore.shared.markSynced(id: item.id, driveFileId: uploadedDriveId)
                } else if let err = lastError {
                    SharedStore.shared.markFailed(id: item.id, error: err)
                }
            } catch {
                SharedStore.shared.markFailed(id: item.id, error: error.localizedDescription)
                lastError = error.localizedDescription
            }
        }

        SharedStore.shared.updatePrefs { $0.lastSyncEpoch = Date().timeIntervalSince1970 }
    }
}
