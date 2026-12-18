import AuthenticationServices
import CryptoKit
import Foundation
import Security
import UIKit

/// Zero-dependency Google Drive REST v3 + OAuth 2.0 PKCE client for iOS.
/// Uses `https://www.googleapis.com/auth/drive.file` so Web (GitHub Pages), Android,
/// and iOS (in the same Google Cloud Project) share access strictly to `Budget Tracker/`.
public final class GoogleDriveClient: NSObject {
    public static let shared = GoogleDriveClient()

    private let scope = "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email"
    private let authEndpoint = "https://accounts.google.com/o/oauth2/v2/auth"
    private let tokenEndpoint = "https://oauth2.googleapis.com/token"
    private let userInfoEndpoint = "https://www.googleapis.com/oauth2/v3/userinfo"
    private let driveApi = "https://www.googleapis.com/drive/v3"
    private let driveUploadApi = "https://www.googleapis.com/upload/drive/v3"
    private let keychainService = "com.budgettracker.companion.gdrive"
    private let keychainAccount = "oauth_tokens"

    private var activeAuthSession: ASWebAuthenticationSession?

    public struct StoredTokens: Codable {
        public var accessToken: String
        public var refreshToken: String?
        public var expiresAt: TimeInterval
        public var email: String?
    }

    public struct DriveFolders {
        public let rootId: String
        public let vaultId: String
        public let inboxId: String
    }

    public enum DriveError: LocalizedError {
        case missingClientId
        case notSignedIn
        case authCancelled
        case invalidCallback
        case httpError(Int, String)
        case decodingError

        public var errorDescription: String? {
            switch self {
            case .missingClientId: return "Google Drive sign-in is not enabled in this build yet."
            case .notSignedIn: return "Google Drive is not connected."
            case .authCancelled: return "Google Sign-In was cancelled."
            case .invalidCallback: return "Could not complete Google Sign-In. Please try again."
            case .httpError(let code, _): return "Could not reach Google Drive (error \(code)). Please try again."
            case .decodingError: return "Could not read response from Google Drive."
            }
        }
    }

    /// Reads the baked-in iOS Google OAuth Client ID from `Info.plist` (`GOOGLE_OAUTH_CLIENT_ID`).
    public var bundledClientId: String {
        if let raw = Bundle.main.object(forInfoDictionaryKey: "GOOGLE_OAUTH_CLIENT_ID") as? String {
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty && !trimmed.hasPrefix("YOUR_") && !trimmed.hasPrefix("$(") {
                return trimmed
            }
        }
        let saved = SharedStore.shared.loadPrefs().googleClientId.trimmingCharacters(in: .whitespacesAndNewlines)
        return saved
    }

    public var isConfigured: Bool {
        !bundledClientId.isEmpty
    }

    #if !APP_EXTENSION
    @MainActor
    public func signIn() async throws -> StoredTokens {
        try await signIn(clientId: bundledClientId)
    }
    #endif

    /// Computes the Google iOS reversed-client-ID redirect URI, e.g.
    /// `12345-abc.apps.googleusercontent.com` -> `com.googleusercontent.apps.12345-abc:/oauth2redirect`.
    public static func redirectUri(for clientId: String) -> (scheme: String, uri: String)? {
        let trimmed = clientId.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let reversed = trimmed.split(separator: ".").reversed().joined(separator: ".")
        return (reversed, "\(reversed):/oauth2redirect")
    }

    // MARK: - Keychain Token Storage

    public func loadTokens() -> StoredTokens? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(StoredTokens.self, from: data)
    }

    public func saveTokens(_ tokens: StoredTokens) {
        guard let data = try? JSONEncoder().encode(tokens) else { return }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
        ]
        SecItemDelete(query as CFDictionary)
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(add as CFDictionary, nil)
    }

    public func clearTokens() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
        ]
        SecItemDelete(query as CFDictionary)
        SharedStore.shared.updatePrefs { $0.driveEmail = nil }
    }

    // MARK: - OAuth 2.0 PKCE Sign-In

    #if !APP_EXTENSION
    @MainActor
    public func signIn(clientId: String) async throws -> StoredTokens {
        let trimmedId = clientId.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let redirect = Self.redirectUri(for: trimmedId) else {
            throw DriveError.missingClientId
        }

        let verifier = generateCodeVerifier()
        let challenge = generateCodeChallenge(from: verifier)

        var comps = URLComponents(string: authEndpoint)!
        comps.queryItems = [
            URLQueryItem(name: "client_id", value: trimmedId),
            URLQueryItem(name: "redirect_uri", value: redirect.uri),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: scope),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "access_type", value: "offline"),
            URLQueryItem(name: "prompt", value: "consent"),
        ]

        guard let authUrl = comps.url else { throw DriveError.invalidCallback }

        let callbackUrl: URL = try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(
                url: authUrl,
                callbackURLScheme: redirect.scheme
            ) { url, error in
                self.activeAuthSession = nil
                if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    continuation.resume(throwing: DriveError.authCancelled)
                } else if let error {
                    continuation.resume(throwing: error)
                } else if let url {
                    continuation.resume(returning: url)
                } else {
                    continuation.resume(throwing: DriveError.invalidCallback)
                }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.activeAuthSession = session
            session.start()
        }

        guard let cbComps = URLComponents(url: callbackUrl, resolvingAgainstBaseURL: false),
              let code = cbComps.queryItems?.first(where: { $0.name == "code" })?.value else {
            throw DriveError.invalidCallback
        }

        var tokens = try await exchangeCode(
            code: code,
            clientId: trimmedId,
            redirectUri: redirect.uri,
            codeVerifier: verifier
        )
        tokens.email = try? await fetchUserEmail(accessToken: tokens.accessToken)
        saveTokens(tokens)
        SharedStore.shared.updatePrefs {
            $0.googleClientId = trimmedId
            $0.driveEmail = tokens.email ?? "Google Drive"
            $0.syncViaDrive = true
        }
        return tokens
    }
    #endif

    public func validAccessToken() async throws -> String {
        guard var tokens = loadTokens() else { throw DriveError.notSignedIn }
        if tokens.expiresAt > Date().timeIntervalSince1970 + 60 {
            return tokens.accessToken
        }
        guard let refreshToken = tokens.refreshToken, !refreshToken.isEmpty else {
            throw DriveError.notSignedIn
        }
        let clientId = bundledClientId
        guard !clientId.isEmpty else { throw DriveError.missingClientId }

        let refreshed = try await refreshAccessToken(refreshToken: refreshToken, clientId: clientId)
        tokens.accessToken = refreshed.accessToken
        tokens.expiresAt = refreshed.expiresAt
        saveTokens(tokens)
        return tokens.accessToken
    }

    // MARK: - Drive REST v3 Operations

    public func ensureFolders(token: String) async throws -> DriveFolders {
        let rootId = try await findOrCreateFolder(name: "Budget Tracker", parentId: nil, token: token)
        let vaultId = try await findOrCreateFolder(name: "vault", parentId: rootId, token: token)
        let inboxId = try await findOrCreateFolder(name: "inbox", parentId: rootId, token: token)
        return DriveFolders(rootId: rootId, vaultId: vaultId, inboxId: inboxId)
    }

    public func downloadVaultMeta(folders: DriveFolders, token: String) async throws -> SyncedVaultMeta? {
        let q = "name = 'meta.json' and '\(folders.vaultId)' in parents and trashed = false"
        guard let fileId = try await findFirstFileId(query: q, token: token) else {
            return nil
        }
        let url = URL(string: "\(driveApi)/files/\(fileId)?alt=media")!
        let data = try await authorizedRequest(url: url, method: "GET", token: token)
        return try JSONDecoder().decode(SyncedVaultMeta.self, from: data)
    }

    public func uploadInboxJson(filename: String, jsonData: Data, folders: DriveFolders, token: String) async throws -> String {
        let boundary = "bt_\(UUID().uuidString.replacingOccurrences(of: "-", with: ""))"
        let metadata: [String: Any] = [
            "name": filename,
            "parents": [folders.inboxId],
            "mimeType": "application/json",
        ]
        let metaData = try JSONSerialization.data(withJSONObject: metadata)

        var body = Data()
        body.append("--\(boundary)\r\n".data(using: .utf8)!)
        body.append("Content-Type: application/json; charset=UTF-8\r\n\r\n".data(using: .utf8)!)
        body.append(metaData)
        body.append("\r\n--\(boundary)\r\n".data(using: .utf8)!)
        body.append("Content-Type: application/json; charset=UTF-8\r\n\r\n".data(using: .utf8)!)
        body.append(jsonData)
        body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)

        let url = URL(string: "\(driveUploadApi)/files?uploadType=multipart&fields=id")!
        let respData = try await authorizedRequest(
            url: url,
            method: "POST",
            token: token,
            contentType: "multipart/related; boundary=\(boundary)",
            body: body
        )
        guard let obj = try JSONSerialization.jsonObject(with: respData) as? [String: Any],
              let id = obj["id"] as? String else {
            throw DriveError.decodingError
        }
        return id
    }

    // MARK: - Helpers

    private func findOrCreateFolder(name: String, parentId: String?, token: String) async throws -> String {
        let escaped = name.replacingOccurrences(of: "'", with: "\\'")
        let parentClause = parentId.map { " and '\($0)' in parents" } ?? " and 'root' in parents"
        let query = "mimeType = 'application/vnd.google-apps.folder' and name = '\(escaped)'\(parentClause) and trashed = false"
        if let existing = try await findFirstFileId(query: query, token: token) {
            return existing
        }
        var payload: [String: Any] = [
            "name": name,
            "mimeType": "application/vnd.google-apps.folder",
        ]
        if let parentId {
            payload["parents"] = [parentId]
        }
        let body = try JSONSerialization.data(withJSONObject: payload)
        let url = URL(string: "\(driveApi)/files?fields=id")!
        let data = try await authorizedRequest(url: url, method: "POST", token: token, contentType: "application/json", body: body)
        guard let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let id = obj["id"] as? String else {
            throw DriveError.decodingError
        }
        return id
    }

    private func findFirstFileId(query: String, token: String) async throws -> String? {
        var comps = URLComponents(string: "\(driveApi)/files")!
        comps.queryItems = [
            URLQueryItem(name: "q", value: query),
            URLQueryItem(name: "fields", value: "files(id,name,modifiedTime)"),
            URLQueryItem(name: "orderBy", value: "modifiedTime desc"),
            URLQueryItem(name: "pageSize", value: "1"),
        ]
        let data = try await authorizedRequest(url: comps.url!, method: "GET", token: token)
        guard let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let files = obj["files"] as? [[String: Any]] else {
            return nil
        }
        return files.first?["id"] as? String
    }

    private func exchangeCode(code: String, clientId: String, redirectUri: String, codeVerifier: String) async throws -> StoredTokens {
        let params = [
            "client_id": clientId,
            "code": code,
            "code_verifier": codeVerifier,
            "grant_type": "authorization_code",
            "redirect_uri": redirectUri,
        ]
        let data = try await postForm(url: URL(string: tokenEndpoint)!, params: params)
        guard let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let accessToken = obj["access_token"] as? String else {
            throw DriveError.decodingError
        }
        let expiresIn = (obj["expires_in"] as? Double) ?? 3500
        let refreshToken = obj["refresh_token"] as? String
        return StoredTokens(
            accessToken: accessToken,
            refreshToken: refreshToken,
            expiresAt: Date().timeIntervalSince1970 + expiresIn,
            email: nil
        )
    }

    private func refreshAccessToken(refreshToken: String, clientId: String) async throws -> StoredTokens {
        let params = [
            "client_id": clientId,
            "refresh_token": refreshToken,
            "grant_type": "refresh_token",
        ]
        let data = try await postForm(url: URL(string: tokenEndpoint)!, params: params)
        guard let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let accessToken = obj["access_token"] as? String else {
            throw DriveError.decodingError
        }
        let expiresIn = (obj["expires_in"] as? Double) ?? 3500
        return StoredTokens(
            accessToken: accessToken,
            refreshToken: refreshToken,
            expiresAt: Date().timeIntervalSince1970 + expiresIn,
            email: nil
        )
    }

    private func fetchUserEmail(accessToken: String) async throws -> String? {
        let data = try await authorizedRequest(url: URL(string: userInfoEndpoint)!, method: "GET", token: accessToken)
        let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        return obj?["email"] as? String
    }

    private func postForm(url: URL, params: [String: String]) async throws -> Data {
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        let encoded = params.map { key, val in
            let k = key.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? key
            let v = val.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? val
            return "\(k)=\(v)"
        }.joined(separator: "&")
        req.httpBody = encoded.data(using: .utf8)

        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            throw DriveError.httpError(code, String(data: data, encoding: .utf8) ?? "")
        }
        return data
    }

    private func authorizedRequest(
        url: URL,
        method: String,
        token: String,
        contentType: String? = nil,
        body: Data? = nil
    ) async throws -> Data {
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let contentType {
            req.setValue(contentType, forHTTPHeaderField: "Content-Type")
        }
        req.httpBody = body

        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            throw DriveError.httpError(code, String(data: data, encoding: .utf8) ?? "")
        }
        return data
    }

    private func generateCodeVerifier() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return Data(bytes).base64URLEncoded()
    }

    private func generateCodeChallenge(from verifier: String) -> String {
        let hash = SHA256.hash(data: Data(verifier.utf8))
        return Data(hash).base64URLEncoded()
    }
}

#if !APP_EXTENSION
extension GoogleDriveClient: ASWebAuthenticationPresentationContextProviding {
    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.first?.windows.first(where: \.isKeyWindow) ?? ASPresentationAnchor()
    }
}
#endif

private extension Data {
    func base64URLEncoded() -> String {
        base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
