# Budget Tracker — iOS Companion (`Quick Capture`)

Native Swift / SwiftUI companion for Budget Tracker (iOS 16+, zero third-party SDK dependencies), sharing the exact *Kinetic Porcelain Atelier* design system (`DESIGN.md`) and Google Drive / iCloud Drive wire contract (`COMPANION_APP_SPEC.md`) with the desktop web app and Android companion.

## Capabilities
- **Kinetic Porcelain Atelier UI**: Locked bright mode (`#FCFCFA` warm porcelain, `#F4F3EF` warm stone), bundled `Manrope` + `JetBrains Mono` fonts with tabular numerals, adaptive atmosphere Balance Hero card (`Ocean` / `Surplus` / `Triage` / `Alert`), and native SwiftUI `FluxKnotRibbonView`.
- **Zero-Backend Async Sync**:
  - **Primary (Google Drive `drive.file`)**: Native `ASWebAuthenticationSession` OAuth 2.0 + PKCE with Keychain refresh tokens — syncs `Budget Tracker/vault/meta.json` and `Budget Tracker/inbox/capture_*.json` directly with the GitHub Pages web app even when the phone is closed.
  - **Optional (iCloud Drive Folder)**: Uses iOS Files folder picker + security-scoped bookmark (works on a **Free Apple ID** with zero paid iCloud entitlements) to sync directly with macOS Chrome Vault Folder.
- **Silent Apple Pay Auto-Capture (`AppIntents`)**: Exposes `LogPaymentIntent` (`openAppWhenRun = false`) so **Apple Shortcuts → Automation → Transaction (Apple Wallet)** logs every Apple Pay tap silently in the background with zero prompts.
- **Split-Screen Share Extension (`BudgetCompanionShare`)**: Share any PDF, receipt image, screenshot, webpage URL, or text/email from Safari, Mail, Files, Photos, or banking apps to read it in a pinch-zoomable `PDFKit`/image viewer while typing a note, picking an account, and sending to Inbox.

## Running on iOS Simulator (macOS)

1. Open the Xcode project:
   ```bash
   open ios/BudgetCompanion.xcodeproj
   ```
2. If you don't have an iOS Simulator runtime installed yet, install it once via Xcode (**Settings → Components → iOS Simulator**) or terminal:
   ```bash
   xcodebuild -downloadPlatform iOS
   ```
3. In Xcode, select the **BudgetCompanion** scheme and any **iPhone Simulator** (e.g. iPhone 16 Pro), then press **Cmd + R**.
   - Or build & launch from terminal:
     ```bash
     xcodebuild -project ios/BudgetCompanion.xcodeproj -scheme BudgetCompanion \
       -sdk iphonesimulator -destination 'platform=iOS Simulator,name=iPhone 16 Pro' build
     ```
4. To test the **Share Extension** in the Simulator: open Safari or Photos inside the Simulator, tap the **Share** button, and select **Log to Budget Tracker**.
5. To test **Apple Pay Auto-Capture** in the Simulator: open **Settings** inside Quick Capture and tap **Test Apple Pay Capture**, or open the Simulator's **Shortcuts** app and run **Log Payment in Quick Capture**.

## Running on Your Physical iPhone (Free Apple ID / Personal Team)

1. Connect your iPhone to your Mac via USB (and tap **Trust This Computer** on the iPhone).
2. Enable **Developer Mode** on your iPhone: **Settings → Privacy & Security → Developer Mode → On** (requires a quick reboot).
3. Open `ios/BudgetCompanion.xcodeproj` in Xcode.
4. In Xcode **Settings → Accounts**, sign in with your regular **Apple ID** (no \$99/yr Developer account required).
5. Select the **BudgetCompanion** project in the left navigator → **Signing & Capabilities**:
   - Select your **Personal Team** for **both** the `BudgetCompanion` target and the `BudgetCompanionShare` target.
   - If Xcode says the bundle identifier is taken, change both to a unique reverse-DNS prefix (e.g. `com.<yourname>.budgetcompanion` and `com.<yourname>.budgetcompanion.share`).
6. Select your physical iPhone in Xcode's device picker and press **Cmd + R**.
7. On the first launch, iOS will prompt you to trust your personal certificate: go to iPhone **Settings → General → VPN & Device Management → your Apple ID → Trust**.
   - Note: With a Free Apple ID, sideloaded apps expire after **7 days** — just plug in (or use Xcode wireless debugging) and press **Cmd + R** to refresh for another 7 days.

## Maintainer Build-Time Google OAuth Setup (Windows + iPhone)
End users never enter OAuth Client IDs (and Mac + iPhone users sync via iCloud Drive with zero sign-in). To enable 1-tap Google Drive sign-in for Windows + iPhone builds:
1. In [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials) (same project as Web & Android), create an **iOS** OAuth Client ID for bundle ID `com.budgettracker.companion`.
2. Paste that Client ID into `GOOGLE_OAUTH_CLIENT_ID` in `ios/BudgetCompanion/Info.plist`.
3. Add the reversed Client ID (`com.googleusercontent.apps.<prefix>`) to `CFBundleURLSchemes` in `ios/BudgetCompanion/Info.plist`.

## 20-Second Apple Pay Shortcuts Setup (on iPhone)
1. Open the **Shortcuts** app → **Automation** tab → **+**.
2. Choose **Transaction** (Apple Wallet) → select the cards you want tracked → choose **Run Immediately** (so it never asks for confirmation).
3. Tap **New Blank Automation** → search for **Log Payment in Quick Capture**.
4. Map the Shortcut input variables:
   - **Amount** → `Transaction Amount`
   - **Merchant** → `Merchant`
   - **Card or Account** → `Card or Pass`
5. Tap **Done**. Every Apple Pay tap now silently queues into Google Drive / iCloud Drive and appears in your GitHub Pages Budget Tracker next time you open it.
