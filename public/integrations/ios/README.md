# Signed iOS Shortcuts (`public/integrations/ios/`)

Apple requires `.shortcut` files to be cryptographically signed before iOS will import them.
You can provide one-tap iOS Shortcuts in either of two ways (or both):

## Shortcut Design Note (Synced Folder)

All iPhone **Synced Folder** shortcuts should use **Save File** (creating one new file per capture inside `iCloud Drive/BudgetTracker/inbox/`, with **Ask Where to Save** OFF and **Overwrite If File Exists** OFF) rather than appending to a shared `.jsonl` file. Saving a separate file per capture prevents iCloud Drive sync conflicts and lets Budget Tracker cleanly archive each file after ingestion.

## Option 1 — Drop Signed `.shortcut` Files Here (Bundled into Starter Kit ZIPs)

1. Build and export your shortcut from the **Shortcuts** app on macOS (`File -> Export...`).
2. Sign it on your Mac so anyone can import it:

   ```bash
   shortcuts sign --mode anyone \
     --input MyShortcut.shortcut \
     --output BudgetTracker-ApplePay-Folder.shortcut
   ```

3. Move the signed `.shortcut` file(s) into this directory (`public/integrations/ios/`) using the exact filenames below:

| Trigger | Channel | Expected Filename |
| --- | --- | --- |
| Apple Pay | Synced Folder | `BudgetTracker-ApplePay-Folder.shortcut` |
| Email Receipts | Synced Folder | `BudgetTracker-Email-Folder.shortcut` |
| Siri Voice | Synced Folder | `BudgetTracker-Siri-Folder.shortcut` |
| Share Sheet | Both | `BudgetTracker-ShareSheet.shortcut` |
| Apple Pay | Todoist | `BudgetTracker-ApplePay-Todoist.shortcut` |
| Email Receipts | Todoist | `BudgetTracker-Email-Todoist.shortcut` |
| Siri Voice | Todoist | `BudgetTracker-Siri-Todoist.shortcut` |

Any matching file placed here is automatically detected and included at the root of the iPhone Starter Kit `.zip` (next to `BudgetTracker/`). Missing files are skipped gracefully.

## Option 2 — Publish iCloud Shortcut Links

1. In the **Shortcuts** app on iPhone or Mac, open a shortcut and choose **Share -> Copy iCloud Link**.
2. Paste each `https://www.icloud.com/shortcuts/...` URL into the corresponding `icloudUrl` field in `IOS_SHORTCUT_LINKS` inside `src/lib/starterKit.ts`.
