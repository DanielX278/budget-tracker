# Budget Tracker — Native Mobile Companion Specification (Android & Future iOS)

This document is the canonical cross-platform specification for the native **Quick Capture** mobile companion app. Use it to keep Android (`android/`) and a future native **iOS** (`ios/`, Swift/SwiftUI) implementation 100% wire-compatible with the Budget Tracker web app (`src/lib/capturePipeline.ts`, `src/lib/vaultFolderSync.ts`, `src/lib/googleDriveSync.ts`).

---

## 1. Design Philosophy & Scope

The companion app is intentionally **minimal** — it does **not** render full budgets, forecasts, analytics, or project planners. It exists for 3-second daily capture, passive payment capture, and quick balance checks in public.

### Visual Tokens (Bright Mode Only — aligned with `DESIGN.md`)
| Role | Hex | Usage |
|---|---|---|
| Canvas ground | `#FCFCFA` | App window, status & navigation bars |
| Tonal sheet | `#F4F3EF` | Composer bar, secondary action tile, outbox cards, settings cards |
| Raised island | `#FFFFFF` | Unselected account pills, inputs inside stone cards |
| Primary ink / CTA | `#16181D` | Primary text, selected account pills, Snap Receipt tile, Send/Log buttons |
| Secondary / muted ink | `#474C57` / `#656B78` | Metadata, hints, timestamps (`>= 4.5:1` contrast) |
| Sky liquidity hero | `#E8F4FD` (text `#0C4A6E`) | Remaining Balance hero card & Google Drive card |
| Surplus / synced | `#E7F8F0` (text `#065F46`) | Synced status pills & active listener badge |
| Triage / warning | `#FEF5E4` (text `#92400E`) | Unconnected / permission-needed status badges |
| Alert / recording | `#FFEBEF` (text `#9F1239`) | Negative balance, live voice recording strip, failed/retry badges |

---

## 2. Shared Google Drive Bridge Contract (Zero Backend)

Both the GitHub Pages web app and native mobile companions connect directly to the user's own Google Drive using Google's non-restricted **`https://www.googleapis.com/auth/drive.file`** scope.

> **Important**: Web, Android, and future iOS OAuth Client IDs **must belong to the same Google Cloud Project**. Under `drive.file`, Google Drive scopes file visibility per Google Cloud Project—so all three platforms share read/write access to `Budget Tracker/` without ever requesting broad access to the rest of the user's Drive.

### Folder Layout inside Google Drive Root (`My Drive`)
```text
Budget Tracker/
├── vault/
│   ├── meta.json        # Written by Desktop; read by Mobile (accounts & balances)
│   └── budget.sqlite    # Optional SQLite backup written by Desktop
├── inbox/
│   └── capture_<YYYY-MM-DDTHH-MM-SS>_<shortId>.json   # Written by Mobile; polled by Desktop
├── processed/           # Archived by Desktop (auto-pruned after 5 days if enabled)
└── failed/              # Unparseable files + .error.txt sidecar moved by Desktop
```

### Contract A: `vault/meta.json` (Desktop → Mobile)
Written by `buildVaultMeta()` in `src/lib/vaultFolderSync.ts` and uploaded by `writeGoogleDriveVaultMeta()` in `src/lib/googleDriveSync.ts`.

```json
{
  "schemaVersion": 2,
  "updatedAt": "2026-12-16T15:30:00.000Z",
  "baseCurrency": "CHF",
  "visibleTotalInBase": 2885.25,
  "lastReconciliationAt": "2026-12-16T10:00:00.000Z",
  "accounts": [
    {
      "id": "acc-rev",
      "name": "Revolut",
      "currency": "EUR",
      "balance": 412.5,
      "balanceInBase": 385.25,
      "excludeFromProjection": false
    }
  ]
}
```
- Mobile hides accounts where `excludeFromProjection === true` from the home balance card (but shows all accounts in per-app account mapping pickers).

### Contract B: `inbox/capture_*.json` (Mobile → Desktop)
Unwrapped by `resolveCompanionEnvelope()` in `src/lib/capturePipeline.ts` (works identically through both browser Google Drive sync and local Vault Folder sync).

```json
{
  "capture_envelope": 1,
  "id": "and_<uuid>",
  "createdAt": "2026-12-16T14:00:00.000Z",
  "kind": "text | notification | image | file | audio",
  "accountHint": "Revolut",
  "noteText": "48.90 CHF electricity bill",

  "text": "12.50 coffee",

  "imageBase64": "<raw base64 without data: prefix>",
  "imageMimeType": "image/jpeg",

  "fileBase64": "<raw base64 without data: prefix>",
  "fileMimeType": "application/pdf | audio/mp4",
  "fileName": "invoice.pdf",

  "notification": {
    "source_os": "android | ios",
    "app": "Google Wallet",
    "title": "Migros Zurich",
    "notification": "CHF 14.80 paid with contactless",
    "big_text": "CHF 14.80 paid at Migros Zurich with Revolut",
    "card": "Revolut",
    "date": "2026-12-16T14:00:00.000Z"
  }
}
```

#### Key Parsing & Offline Rules on Desktop
1. **`kind: "text"`**: Parsed 100% offline via `parseTaskPayload()`.
2. **`kind: "notification"`**: Parsed 100% offline via `parseTaskPayload()` + `accountHint`/`card` matching + 15-minute cross-source fuzzy deduplication (automatically drops duplicates when both Wallet and a bank app fire for one card tap).
3. **`kind: "image"`**: Compressed to `<= 1280px` JPEG (~100–200 KB). Desktop tries Gemini Vision (if API key configured) → falls back to offline Tesseract OCR → falls back to `noteText`.
4. **`kind: "file"` (PDF) & `kind: "audio"`**: If Desktop has a Gemini API key, parses via `parseReceiptMediaWithAI()` using `noteText` as context. If **no** Gemini API key is configured, Desktop falls back to parsing `noteText` offline via `parseTaskPayload()`—so typing/dictating while reading a shared PDF works 100% without AI keys.

---

## 3. Screens & Core Flows

### Screen 1: Companion Home (`MainActivity.kt` / future `HomeView.swift`)
1. **Top Header**: Title (`Quick Capture`), Drive sync status pill (`Connect Drive` / `N queued` / `Drive linked` — tap to trigger sync), and `Settings` pill.
2. **Remaining Balance Hero (`#E8F4FD`, `28dp` radius)**:
   - Masked by default (`••••• CHF`) for privacy in public; tap balance or `Show`/`Hide` button to toggle visibility.
   - Freshness timestamp (`Updated 3m ago`).
   - Horizontally scrollable **Account Pills** (`Revolut · •••` or `Revolut · 412.50 EUR`). Tapping a pill selects it as the explicit `accountHint` for the next capture (tapping again resets to `Auto`).
3. **2 Primary Action Tiles**:
   - **Snap Receipt** (`#16181D`): Opens camera → compresses EXIF-rotated JPEG (`<= 1280px`, Q78) → opens Screen 2 (Preview & Log).
   - **Open File** (`#F4F3EF`): Opens document picker (`application/pdf`, `image/*`, `text/plain`, `message/rfc822`) → opens Screen 2.
4. **Warm-Stone Composer (`#F4F3EF`)**:
   - Active account banner (`Logging to Revolut · Reset to Auto`) when an account pill is active.
   - Live recording strip when Voice is active.
   - Shorthand input (`12.50 coffee, 45 CHF coop…`) + **Voice** button (prefers on-device speech-to-text; falls back to `.m4a` recording) + **Log** button.
5. **Recent Captures Outbox**:
   - Local SQLite queue (`OutboxDb.kt`) showing pending, uploaded (`In Drive`), and failed (`Retry` tap-to-requeue) entries, including passively logged Wallet/bank notifications, plus `Remove` and `Clear synced`.
   - Local attachment files are deleted automatically once Drive returns HTTP 200.

### Screen 2: Split-Screen Share & Document Viewer (`ShareViewerActivity.kt` / future iOS Share Extension + `DocumentPreviewView.swift`)
- Invoked from OS Share Sheet (`ACTION_SEND` / `ACTION_VIEW` on Android; **Share Extension** on iOS) OR internally after camera/file pick.
- **Top ~60%**:
  - **PDF**: Native multi-page renderer (`PdfRenderer` on Android / `PDFKit` `PDFView` on iOS) with pinch-to-zoom, double-tap zoom, pan, and floating `Prev / 1 of N / Next` pager pill.
  - **Image**: Pinch-zoomable, pannable bitmap canvas.
  - **Text / `.eml`**: Clean scrollable reader.
- **Bottom ~40%**:
  - Account selector pills (`Auto` + synced accounts).
  - Optional shorthand text input + Voice dictation mic (so you can read the total/merchant right off the document above).
  - Primary **Send to Inbox** pill (works with zero typing to let Desktop parse the attachment, or pairs your typed/spoken `noteText` + `accountHint` with the attachment).

### Screen 3: Settings (`CompanionSettingsActivity.kt` / future `SettingsView.swift`)
1. **Google Drive Bridge**: 1-tap Google Sign-In (`drive.file`), connected email readout, `Sync Now`, `Sign out`, and copyable OAuth setup metadata (package/bundle ID + Android SHA-1).
2. **Payment Auto-Capture**: Permission toggle + watched app list + optional per-app account mapping.

---

## 4. Android Implementation Map (`android/`)

| File | Responsibility |
|---|---|
| `CompanionModels.kt` | Data models (`SyncedVaultMeta`, `OutboxItem`, `CaptureKind`, `OutboxStatus`) and `CompanionPrefs` |
| `OutboxDb.kt` | `SQLiteOpenHelper` offline queue + `buildEnvelopeJson()` (`capture_envelope: 1` serializer) |
| `DriveClient.kt` | Pure `HttpsURLConnection` + `org.json` Google Drive REST v3 client (`GoogleAuthUtil` token + 401 refresh) |
| `DriveSyncWorker.kt` | `WorkManager` Doze-safe background uploader (`NetworkType.CONNECTED`, exponential backoff) |
| `NotificationFilter.kt` | Payment/bank package heuristics, OTP/promo rejection, currency+amount regex, 2-minute dedupe hash |
| `ExpenseNotificationService.kt` | `NotificationListenerService` capturing Google Wallet + user-selected bank notifications silently |
| `MediaUtils.kt` | EXIF-aware `<= 1280px` JPEG compression, 10 MB safety cap, Base64, APK SHA-1 extraction |
| `VoiceCaptureHelper.kt` | On-device `SpeechRecognizer` dictation with `MediaRecorder` `.m4a` fallback |
| `DocumentCanvasView.kt` | Zero-dependency pinch-zoom, double-tap zoom, and pan canvas for photos & PDF pages |
| `MainActivity.kt` | Minimal bright-porcelain Companion Home |
| `ShareViewerActivity.kt` | Split-screen live PDF/image/text viewer for OS Share Sheet & camera/file captures |
| `CompanionSettingsActivity.kt` | Google Drive auth, SHA-1 copy helper, Notification Access & per-app account mapping |

---

## 5. Future iOS Porting Guide (Swift / SwiftUI)

When building `ios/` in the future, reuse the **exact same Google Drive folder layout and `capture_envelope: 1` JSON contract** so zero web-side changes are needed.

### 1:1 Component Mapping
| Capability | Android (`android/`) | iOS (`ios/` — Recommended Native Stack) |
|---|---|---|
| **UI Framework** | Kotlin + Android Views | Swift + SwiftUI (locked `.preferredColorScheme(.light)`, exact hex tokens from §1) |
| **Google Drive Auth** | `play-services-auth` (`GoogleSignIn` + `GoogleAuthUtil`) | `GoogleSignIn-iOS` (`GIDSignIn`, scope `https://www.googleapis.com/auth/drive.file`, using an **iOS OAuth Client ID** in the *same* Google Cloud Project) |
| **Drive REST & Background Sync** | `HttpsURLConnection` + `WorkManager` | `URLSession` (background session config for uploads) + `BGProcessingTask` + App Group shared SQLite/JSON outbox |
| **Offline Outbox Storage** | `SQLiteOpenHelper` | Lightweight `sqlite3` (C API built into iOS) stored inside an **App Group container** (`group.com.budgettracker.companion`) so the Main App, Share Extension, and App Intents share the same queue |
| **Share-While-Viewing** | `ShareViewerActivity` (`ACTION_SEND`) + `PdfRenderer` | **iOS Share Extension** (`NSExtensionActivationSupportsFileWithMaxCount`, `Image`, `Text`, `PDF`) using Apple's built-in **`PDFKit` (`PDFView`)** + SwiftUI zoomable `Image` on top, bottom sheet with Account pills + note + `Send to Inbox` |
| **Receipt Camera** | `TakePicture` + `FileProvider` | `VNDocumentCameraViewController` (VisionKit — built-in auto-deskewing receipt scanner!) or `UIImagePickerController`, compressed to `<= 1280px` JPEG |
| **Voice Capture** | `SpeechRecognizer` + `MediaRecorder` | Apple **`Speech` (`SFSpeechRecognizer`, `requiresOnDeviceRecognition = true`)** with `AVAudioRecorder` `.m4a` fallback |
| **Wallet & Bank Auto-Capture** | `NotificationListenerService` (Google Wallet + Bank Apps) | **Platform Difference (see below)** |

### Important iOS Platform Constraint: Bank & Apple Pay Notifications
Unlike Android, **iOS does not allow third-party apps to read notifications from other apps** (`NotificationListenerService` has no iOS equivalent). To achieve the same low-friction auto-capture on iOS without MacroDroid:
1. **Apple Pay / Apple Wallet (Native & Automatic)**:
   - Expose an **App Intent (`LogPaymentIntent`)** inside the iOS companion app that accepts `(amount, merchant, card, date)` and writes directly into the App Group outbox + triggers background Drive upload.
   - Users create a single 2-step **Apple Shortcuts → Automation → Transaction (When I tap any Wallet card)** rule that calls **`Log Payment in Quick Capture`** (`Run Immediately`, zero confirmation prompts!). Because it invokes the native App Intent instead of crafting raw JSON/HTTP calls, setup takes ~20 seconds and works offline.
2. **Bank Emails / PDFs / Bank App Receipts**:
   - Handled natively via the **iOS Share Extension** (view PDF/screenshot while logging) and optional **iOS Action Button / Lock Screen Widget** launching `Quick Capture` straight into Voice or Snap Receipt.
3. **Optional iCloud Drive Alternative on iOS**:
   - Because `vaultFolderSync.ts` on macOS Chrome already supports binding `iCloud Drive/Budget Tracker/`, the iOS app can optionally offer an **iCloud Drive folder** toggle alongside **Google Drive** using the exact same `vault/meta.json` and `inbox/capture_*.json` files.
