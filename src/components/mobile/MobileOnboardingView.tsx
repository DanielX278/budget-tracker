import { useState } from 'react';
import { toast } from 'sonner';
import { FluxKnotRibbon } from './FluxKnotRibbon';
import { MobileQrScannerModal } from './MobileQrScannerModal';
import { COMPANION_SHORTCUTS, detectMobilePlatform } from './mobilePlatform';
import { parsePairingQrUrl, type PairingQrPayload } from '@/lib/pairingQr';
import { connectMobileGoogleDrive } from '@/lib/mobileDriveSync';
import { triggerFileDownload } from '@/lib/backup-utils';
import { buildAndroidFolderMacroDroidTemplateJson } from '@/lib/mobileSyncSetup';

interface MobileOnboardingViewProps {
  initialStep?: 1 | 2;
  pairedDesktopLabel: string;
  initialError?: string | null;
  incomingPairing?: PairingQrPayload | null;
  onConsumeIncomingPairing?: () => void;
  onPairedInPlace: () => Promise<void>;
  onFinish: () => void;
}

/**
 * Calm 2-step first-run onboarding matching `ios/BudgetCompanion/OnboardingView.swift`.
 * Step 1: Pair with your computer (Scan QR code, Connect without QR, Skip for now).
 * Step 2: Optional automatic capture (Apple Pay Wallet shortcut on iOS, MacroDroid/Share on Android).
 */
export function MobileOnboardingView({
  initialStep = 1,
  pairedDesktopLabel,
  initialError = null,
  incomingPairing = null,
  onConsumeIncomingPairing,
  onPairedInPlace,
  onFinish,
}: MobileOnboardingViewProps) {
  const [step, setStep] = useState<1 | 2>(initialStep);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);

  const platform = detectMobilePlatform();
  const isAndroid = platform === 'android';

  const startDriveConnect = async (expected: PairingQrPayload | null) => {
    setIsConnecting(true);
    setErrorMessage(null);
    const result = await connectMobileGoogleDrive(expected);
    if (result.status === 'redirecting') {
      return;
    }
    setIsConnecting(false);
    if (result.error) {
      setErrorMessage(result.error);
      return;
    }
    await onPairedInPlace();
    onConsumeIncomingPairing?.();
    setStep(2);
  };

  const handleScannedQr = (raw: string) => {
    setShowQrScanner(false);
    const payload = parsePairingQrUrl(raw);
    if (!payload) {
      setErrorMessage(
        "That doesn't look like a Budget Tracker pairing code. Make sure you're scanning the QR code in Settings → Sync on your computer.",
      );
      return;
    }
    if (payload.mode === 'icloud') {
      setErrorMessage(
        'That QR code is set to iCloud Folder. Switch it to Google Drive in Desktop Settings → Sync (works with both Mac and Windows), or tap "Connect without QR" below.',
      );
      return;
    }
    void startDriveConnect(payload);
  };

  const handleDownloadAndroidMacro = () => {
    triggerFileDownload(
      'android-folder-payments.macro',
      buildAndroidFolderMacroDroidTemplateJson(),
      'application/json',
    );
    toast.success('Downloaded android-folder-payments.macro');
  };

  return (
    <div className="min-h-dvh bg-[#FCFCFA] text-[#16181D] flex flex-col justify-between pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {/* Decorative Flux Knot banner */}
      <div className="px-5">
        <div
          className={`relative h-44 w-full rounded-[32px] overflow-hidden transition-colors duration-300 ${
            step === 1 ? 'bg-[#E8F4FD]' : 'bg-[#E7F8F0]'
          }`}
        >
          <FluxKnotRibbon
            atmosphere={step === 1 ? 'ocean' : 'surplus'}
            className="h-full w-full"
          />
        </div>
      </div>

      {/* Main step content */}
      <div className="flex-1 flex items-center">
        <div className="w-full max-w-md mx-auto px-6 py-6 space-y-4">
          {step === 1 ? (
            <>
              <span className="inline-flex items-center rounded-full bg-[#F4F3EF] px-3 py-1 text-[12px] font-semibold text-[#474C57]">
                Step 1 of 2
              </span>

              <h1 className="text-[30px] leading-[1.15] font-bold tracking-[-0.025em] text-[#16181D]">
                {incomingPairing
                  ? `Pair with ${incomingPairing.desktopLabel}`
                  : 'Pair with your computer'}
              </h1>

              <p className="text-[16px] leading-relaxed text-[#474C57]">
                {incomingPairing
                  ? 'Tap below to sign in with Google Drive and finish linking your phone.'
                  : 'Open Budget Tracker on your computer, go to Settings → Sync, and scan the QR code.'}
              </p>

              {errorMessage && (
                <div className="rounded-2xl bg-[#FFEBEF] px-3.5 py-3 text-[13.5px] leading-snug text-[#881337]">
                  {errorMessage}
                </div>
              )}

              <div className="pt-1.5 space-y-3.5">
                {incomingPairing ? (
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={() => void startDriveConnect(incomingPairing)}
                    className="w-full min-h-[52px] rounded-full bg-[#16181D] hover:bg-[#16181D]/90 text-white text-[16px] font-semibold transition-transform active:scale-[0.98] disabled:opacity-60"
                  >
                    {isConnecting ? 'Connecting…' : 'Sign in with Google Drive'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={() => {
                      setErrorMessage(null);
                      setShowQrScanner(true);
                    }}
                    className="w-full min-h-[52px] rounded-full bg-[#16181D] hover:bg-[#16181D]/90 text-white text-[16px] font-semibold transition-transform active:scale-[0.98] disabled:opacity-60"
                  >
                    {isConnecting ? 'Connecting…' : 'Scan QR code'}
                  </button>
                )}

                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={() =>
                      incomingPairing ? setShowQrScanner(true) : void startDriveConnect(null)
                    }
                    className="min-h-11 text-[14px] font-semibold text-[#0C4A6E] hover:opacity-80 disabled:opacity-50"
                  >
                    {incomingPairing ? 'Scan another QR' : 'Connect without QR'}
                  </button>

                  <button
                    type="button"
                    onClick={onFinish}
                    className="min-h-11 text-[14px] font-semibold text-[#656B78] hover:text-[#16181D]"
                  >
                    Skip for now
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <span className="inline-flex items-center rounded-full bg-[#E7F8F0] px-3 py-1 text-[12px] font-semibold text-[#064E3B]">
                Paired with {pairedDesktopLabel}
              </span>

              {isAndroid ? (
                <>
                  <h1 className="text-[28px] leading-[1.15] font-bold tracking-[-0.025em] text-[#16181D]">
                    Share &amp; auto-capture
                  </h1>

                  <p className="text-[16px] leading-relaxed text-[#474C57]">
                    Add Quick Capture to your Home Screen to share receipts directly from any app, or import our MacroDroid template to log bank notifications automatically.
                  </p>

                  <div className="pt-1.5 space-y-2.5">
                    <button
                      type="button"
                      onClick={handleDownloadAndroidMacro}
                      className="w-full min-h-[52px] rounded-full bg-[#16181D] hover:bg-[#16181D]/90 text-white text-[16px] font-semibold transition-transform active:scale-[0.98]"
                    >
                      Get Wallet &amp; Bank macro
                    </button>

                    <button
                      type="button"
                      onClick={onFinish}
                      className="w-full min-h-[48px] rounded-full bg-[#F4F3EF] hover:bg-[#ECEAE4] text-[#16181D] text-[15px] font-semibold transition-colors"
                    >
                      Done
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h1 className="text-[28px] leading-[1.15] font-bold tracking-[-0.025em] text-[#16181D]">
                    Log Apple Pay automatically
                  </h1>

                  <p className="text-[16px] leading-relaxed text-[#474C57]">
                    Add our Wallet shortcut so every Apple Pay tap is saved for you—no need to open the app.
                  </p>

                  <p className="text-[13.5px] leading-relaxed text-[#656B78]">
                    After adding it, open Apple Shortcuts → Automation → Transaction, pick this shortcut, and turn on Run Immediately.
                  </p>

                  <div className="pt-1.5 space-y-2.5">
                    <a
                      href={COMPANION_SHORTCUTS.walletUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center w-full min-h-[52px] rounded-full bg-[#16181D] hover:bg-[#16181D]/90 text-white text-[16px] font-semibold transition-transform active:scale-[0.98]"
                    >
                      Get Wallet shortcut
                    </a>

                    <button
                      type="button"
                      onClick={onFinish}
                      className="w-full min-h-[48px] rounded-full bg-[#F4F3EF] hover:bg-[#ECEAE4] text-[#16181D] text-[15px] font-semibold transition-colors"
                    >
                      Done
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>

      <div className="h-4" />

      <MobileQrScannerModal
        open={showQrScanner}
        onScanned={handleScannedQr}
        onClose={() => setShowQrScanner(false)}
      />
    </div>
  );
}
