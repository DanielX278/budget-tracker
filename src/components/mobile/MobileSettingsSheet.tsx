import { useState } from 'react';
import { toast } from 'sonner';
import { MobileQrScannerModal } from './MobileQrScannerModal';
import {
  COMPANION_SHORTCUTS,
  detectMobilePlatform,
  formatRelativeEpoch,
  isStandalonePwa,
} from './mobilePlatform';
import {
  connectMobileGoogleDrive,
  hasPersistentOAuthProxy,
  type MobileCompanionPrefs,
} from '@/lib/mobileDriveSync';
import { parsePairingQrUrl, type PairingQrPayload } from '@/lib/pairingQr';
import { triggerFileDownload } from '@/lib/backup-utils';
import {
  buildAndroidFolderEmailMacroDroidTemplateJson,
  buildAndroidFolderMacroDroidTemplateJson,
} from '@/lib/mobileSyncSetup';

interface MobileSettingsSheetProps {
  open: boolean;
  connected: boolean;
  isSyncing: boolean;
  prefs: MobileCompanionPrefs;
  pairedDesktopLabel: string;
  lastError: string | null;
  onClose: () => void;
  onSyncNow: () => Promise<void>;
  onPairedInPlace: () => Promise<void>;
  onDisconnect: () => void;
}

/**
 * Slide-over Settings view matching `ios/BudgetCompanion/SettingsView.swift`.
 * 1. Unified Computer & Sync Card (#E8F4FD)
 * 2. Platform Automations Card (#E7F8F0):
 *    - iOS: exact Apple Shortcuts card (Apple Pay & Wallet + Voice with Siri)
 *    - Android: MacroDroid downloads + Android Share Sheet tip
 * 3. Add to Home Screen hint (hidden once running as a standalone PWA)
 */
export function MobileSettingsSheet({
  open,
  connected,
  isSyncing,
  prefs,
  pairedDesktopLabel,
  lastError,
  onClose,
  onSyncNow,
  onPairedInPlace,
  onDisconnect,
}: MobileSettingsSheetProps) {
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  if (!open) return null;

  const platform = detectMobilePlatform();
  const isAndroid = platform === 'android';
  const standalone = isStandalonePwa();
  const persistentAuth = hasPersistentOAuthProxy();

  const startDriveConnect = async (expected: PairingQrPayload | null) => {
    setIsConnecting(true);
    setStatusBanner(null);
    const result = await connectMobileGoogleDrive(expected);
    if (result.status === 'redirecting') return;
    setIsConnecting(false);
    if (result.error) {
      setStatusBanner(result.error);
      return;
    }
    await onPairedInPlace();
    toast.success('Connected to Google Drive');
  };

  const handleScannedQr = (raw: string) => {
    setShowQrScanner(false);
    const payload = parsePairingQrUrl(raw);
    if (!payload) {
      setStatusBanner(
        "That doesn't look like a Budget Tracker pairing code. Scan the QR code from Settings → Sync on your computer.",
      );
      return;
    }
    if (payload.mode === 'icloud') {
      setStatusBanner(
        'That QR code is set to iCloud Folder. Switch Desktop Settings → Sync to Google Drive, or tap "Connect manually" below.',
      );
      return;
    }
    void startDriveConnect(payload);
  };

  const downloadMacro = (filename: string, content: string) => {
    triggerFileDownload(filename, content, 'application/json');
    toast.success(`Downloaded ${filename}`);
  };

  const bannerText = statusBanner || lastError;

  return (
    <div
      className="fixed inset-0 z-40 bg-[#FCFCFA] text-[#16181D] flex flex-col pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      {/* Navigation bar */}
      <div className="flex items-center justify-between px-4 py-3 shrink-0">
        <div className="w-14" aria-hidden="true" />
        <h2 className="text-[17px] font-bold tracking-tight text-[#16181D]">Settings</h2>
        <button
          type="button"
          onClick={onClose}
          className="w-14 text-right min-h-10 text-[15px] font-semibold text-[#16181D] hover:opacity-75"
        >
          Done
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-8">
        <div className="max-w-md mx-auto space-y-[18px]">
          {/* 1. Unified Computer & Sync Card */}
          <section className="rounded-[28px] bg-[#E8F4FD] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[17px] font-bold tracking-tight text-[#0C4A6E]">
                {connected ? `Paired with ${pairedDesktopLabel}` : 'Pair with your computer'}
              </h3>
              <span
                className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold ${
                  connected
                    ? 'bg-[#E7F8F0] text-[#064E3B]'
                    : 'bg-[#FEF5E4] text-[#78350F]'
                }`}
              >
                {connected ? 'Connected' : 'Not paired'}
              </span>
            </div>

            {connected ? (
              <>
                <div className="space-y-0.5">
                  <p className="text-[13.5px] font-semibold text-[#16181D]">
                    {prefs.driveEmail ? `Google Drive · ${prefs.driveEmail}` : 'Google Drive'}
                  </p>
                  <p className="text-[12.5px] tabular-nums text-[#474C57]">
                    {formatRelativeEpoch(prefs.lastSyncEpoch)}
                    {persistentAuth ? ' · Always signed in' : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void onSyncNow()}
                    className="min-h-10 rounded-full bg-[#16181D] hover:bg-[#16181D]/90 px-4 py-2 text-[13.5px] font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60"
                  >
                    {isSyncing ? 'Syncing…' : 'Sync now'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setStatusBanner(null);
                      setShowQrScanner(true);
                    }}
                    className="min-h-10 rounded-full bg-white hover:bg-white/90 px-3.5 py-2 text-[13.5px] font-semibold text-[#16181D] transition-colors"
                  >
                    Switch computer
                  </button>
                </div>

                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onDisconnect();
                      setStatusBanner(null);
                    }}
                    className="min-h-9 text-[13px] font-semibold text-[#881337] hover:opacity-80"
                  >
                    Disconnect
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-[14px] leading-relaxed text-[#474C57]">
                  Open Budget Tracker on your computer, go to Settings → Sync, and scan the QR code once.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={() => {
                      setStatusBanner(null);
                      setShowQrScanner(true);
                    }}
                    className="min-h-11 rounded-full bg-[#16181D] hover:bg-[#16181D]/90 px-4.5 py-2.5 text-[14px] font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60"
                  >
                    {isConnecting ? 'Connecting…' : 'Scan QR code'}
                  </button>

                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={() => void startDriveConnect(null)}
                    className="min-h-11 text-[13.5px] font-semibold text-[#0C4A6E] hover:opacity-80 disabled:opacity-50"
                  >
                    Sign in with Google Drive
                  </button>
                </div>
              </>
            )}
          </section>

          {/* 2. Platform Automations Card (iOS Apple Shortcuts / Android MacroDroid + Share Sheet) */}
          {isAndroid ? (
            <section className="rounded-[28px] bg-[#E7F8F0] p-5 space-y-3.5">
              <h3 className="text-[17px] font-bold tracking-tight text-[#064E3B]">
                Android Automations
              </h3>
              <p className="text-[13.5px] leading-relaxed text-[#474C57]">
                Log Google Wallet and bank notifications automatically with MacroDroid, or share any receipt directly to Quick Capture.
              </p>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3 rounded-[18px] bg-white p-3.5">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[14.5px] font-semibold text-[#16181D]">
                      Wallet &amp; Bank Notifications
                    </p>
                    <p className="text-[13px] leading-snug text-[#474C57]">
                      Logs contactless and banking notifications automatically.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadMacro(
                        'android-folder-payments.macro',
                        buildAndroidFolderMacroDroidTemplateJson(),
                      )
                    }
                    className="shrink-0 min-h-9 rounded-full bg-[#16181D] px-3.5 py-1.5 text-[13px] font-semibold text-white"
                  >
                    Get
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-[18px] bg-white p-3.5">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[14.5px] font-semibold text-[#16181D]">Email Receipts</p>
                    <p className="text-[13px] leading-snug text-[#474C57]">
                      Captures receipt notifications from Gmail, Outlook, or Spark.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadMacro(
                        'android-folder-emails.macro',
                        buildAndroidFolderEmailMacroDroidTemplateJson(),
                      )
                    }
                    className="shrink-0 min-h-9 rounded-full bg-[#16181D] px-3.5 py-1.5 text-[13px] font-semibold text-white"
                  >
                    Get
                  </button>
                </div>
              </div>

              <p className="text-[12.5px] leading-relaxed text-[#474C57]">
                Tip: Install Quick Capture from Chrome (Add to Home Screen) to share screenshots, photos, and PDFs straight into the split-screen viewer.
              </p>
            </section>
          ) : (
            <section className="rounded-[28px] bg-[#E7F8F0] p-5 space-y-3.5">
              <h3 className="text-[17px] font-bold tracking-tight text-[#064E3B]">
                Apple Shortcuts
              </h3>
              <p className="text-[13.5px] leading-relaxed text-[#474C57]">
                Add these shortcuts to log Apple Pay taps automatically or speak expenses to Siri.
              </p>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3 rounded-[18px] bg-white p-3.5">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[14.5px] font-semibold text-[#16181D]">
                      Apple Pay &amp; Wallet
                    </p>
                    <p className="text-[13px] leading-snug text-[#474C57]">
                      Logs card and Apple Pay payments without opening the app.
                    </p>
                  </div>
                  <a
                    href={COMPANION_SHORTCUTS.walletUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 inline-flex items-center justify-center min-h-9 rounded-full bg-[#16181D] px-3.5 py-1.5 text-[13px] font-semibold text-white"
                  >
                    Get
                  </a>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-[18px] bg-white p-3.5">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[14.5px] font-semibold text-[#16181D]">Voice with Siri</p>
                    <p className="text-[13px] leading-snug text-[#474C57]">
                      Ask Siri to log an expense by amount and note.
                    </p>
                  </div>
                  <a
                    href={COMPANION_SHORTCUTS.siriUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 inline-flex items-center justify-center min-h-9 rounded-full bg-[#16181D] px-3.5 py-1.5 text-[13px] font-semibold text-white"
                  >
                    Get
                  </a>
                </div>
              </div>

              <p className="text-[12.5px] leading-relaxed text-[#474C57]">
                Tip: After adding Apple Pay &amp; Wallet, open Apple Shortcuts → Automation → Transaction, pick this shortcut, and turn on Run Immediately.
              </p>
            </section>
          )}

          {/* 3. Standalone Home Screen install helper (only when running inside a browser tab) */}
          {!standalone && (
            <section className="rounded-[24px] bg-[#F4F3EF] p-4 space-y-1">
              <p className="text-[13.5px] font-semibold text-[#16181D]">Add to Home Screen</p>
              <p className="text-[12.5px] leading-relaxed text-[#474C57]">
                {isAndroid
                  ? 'Tap Chrome menu (⋮) → Add to Home screen to use Quick Capture full-screen and receive shared receipts.'
                  : 'In Safari, tap Share → Add to Home Screen to launch Quick Capture full-screen like a native app.'}
              </p>
            </section>
          )}

          {bannerText && (
            <div className="rounded-2xl bg-[#FFEBEF] px-3.5 py-3 text-[13.5px] leading-snug text-[#881337]">
              {bannerText}
            </div>
          )}
        </div>
      </div>

      <MobileQrScannerModal
        open={showQrScanner}
        onScanned={handleScannedQr}
        onClose={() => setShowQrScanner(false)}
      />
    </div>
  );
}
