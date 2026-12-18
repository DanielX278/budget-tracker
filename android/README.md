# Budget Tracker — Android Companion (`Quick Capture`)

Ultra-minimal native Kotlin companion for Budget Tracker (API 26–34, 4 direct dependencies, ~2–3 MB APK).

## Capabilities
- **Minimal Companion Home**: Masked `•••••` balance hero, 1-tap synced account chips, Snap Receipt, Open File, text & on-device voice expense composer, and offline SQLite outbox.
- **Google Wallet & Bank Auto-Capture**: Built-in `NotificationListenerService` that watches Google Wallet (`com.google.android.apps.walletnfcrel`) and your enabled banking apps, filters out OTPs and marketing promos, maps apps to accounts, and uploads captures to Google Drive in the background via `WorkManager`.
- **View Document While Logging**: Native Android Share Sheet (`ACTION_SEND` / `ACTION_VIEW`) opens PDFs (`PdfRenderer`), receipt images, screenshots, and `.eml`/text files in a live pinch-zoomable split-screen viewer so you can read totals while typing, dictating, picking an account, or sending the file directly.
- **100% User-Owned Google Drive Bridge**: Shares `Budget Tracker/vault/meta.json` and `Budget Tracker/inbox/` over `drive.file` scope with the GitHub Pages web app—no backend server required.

## Local Build & Install (macOS)
```bash
cd android
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew assembleDebug
~/Library/Android/sdk/platform-tools/adb install -r app/build/outputs/apk/debug/app-debug.apk
```

## One-Time Google Cloud OAuth Setup
1. Open [Google Cloud Console](https://console.cloud.google.com/apis/credentials) and create/select a project.
2. Enable **Google Drive API** and add your Gmail address as a **Test User** under *OAuth consent screen*.
3. Create a **Web application** OAuth Client ID with Authorized JavaScript origin `https://danielx278.github.io` (and `http://localhost:5175` for local dev), then paste it into Budget Tracker Web → **Settings → Sync → Google Drive**.
4. In the **same project**, create an **Android** OAuth Client ID using:
   - Package name: `com.budgettracker.companion`
   - SHA-1 fingerprint: copied directly from the Android app's **Settings** screen.
