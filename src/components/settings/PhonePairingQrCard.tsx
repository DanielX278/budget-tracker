import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Pencil, QrCode } from 'lucide-react';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import {
  buildUniversalPairingQrUrl,
  getDesktopLabel,
  getOrCreateVaultId,
  isMacDesktop,
  setDesktopLabel,
  type PairingSyncMode,
} from '@/lib/pairingQr';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface PhonePairingQrCardProps {
  sync: SyncCoordinatorState;
}

export function PhonePairingQrCard({ sync }: PhonePairingQrCardProps) {
  const folderConnected = sync.vaultStatus === 'connected';
  const gdriveConnected = sync.gdriveStatus === 'connected';
  const isReady = folderConnected || gdriveConnected;

  const vaultId = useMemo(
    () => getOrCreateVaultId(),
    // Re-read after connecting a folder or Drive in case an existing vaultId was adopted
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [folderConnected, gdriveConnected],
  );
  const [label, setLabel] = useState<string>(() => getDesktopLabel());
  const [editingLabel, setEditingLabel] = useState(false);
  const [labelDraft, setLabelDraft] = useState(label);
  const [selectedMode, setSelectedMode] = useState<PairingSyncMode>(() =>
    isMacDesktop() ? 'icloud' : 'gdrive',
  );
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const effectiveMode: PairingSyncMode | null = useMemo(() => {
    if (folderConnected && gdriveConnected) return selectedMode;
    if (folderConnected) return 'icloud';
    if (gdriveConnected) return 'gdrive';
    return null;
  }, [folderConnected, gdriveConnected, selectedMode]);

  const folderName = sync.vaultFolderName || 'Budget Tracker';

  const qrPayload = useMemo(() => {
    if (!effectiveMode) return null;
    return buildUniversalPairingQrUrl({
      vaultId,
      mode: effectiveMode,
      desktopLabel: label,
      folderName,
    });
  }, [effectiveMode, vaultId, label, folderName]);

  useEffect(() => {
    let cancelled = false;
    if (!qrPayload) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(qrPayload, {
      width: 220,
      margin: 2,
      color: { dark: '#16181D', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrPayload]);

  const saveLabel = () => {
    const saved = setDesktopLabel(labelDraft);
    setLabel(saved);
    setLabelDraft(saved);
    setEditingLabel(false);
    // Push updated desktop label into vault/meta.json
    void sync.syncNow(false);
  };

  if (!isReady) {
    return (
      <div className="rounded-3xl bg-[#F4F3EF] p-5 sm:p-6 flex items-center gap-4">
        <div className="h-12 w-12 rounded-2xl bg-white flex items-center justify-center shrink-0 text-foreground/60">
          <QrCode className="h-6 w-6" />
        </div>
        <div className="space-y-0.5">
          <h4 className="text-[17px] font-semibold text-foreground">
            Ready when you are
          </h4>
          <p className="text-[14.5px] leading-relaxed text-foreground/75">
            Connect your iCloud folder or sign in with Google above to get your one-time pairing QR code.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-3xl bg-[#E7F8F0] p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center gap-6">
      {/* QR Code island */}
      <div className="rounded-2xl bg-white p-3 shrink-0 shadow-[0_2px_10px_rgba(22,24,29,0.06)]">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="Pairing QR code for the Budget Tracker phone app"
            className="h-44 w-44 rounded-lg block"
          />
        ) : (
          <div className="h-44 w-44 rounded-lg bg-[#F4F3EF] flex items-center justify-center text-xs text-foreground/60">
            Generating…
          </div>
        )}
      </div>

      {/* Plain-English instructions & computer name */}
      <div className="space-y-3.5 flex-1 min-w-0">
        <div className="space-y-1">
          <h4 className="text-[17px] font-semibold text-foreground">
            Scan once with your phone
          </h4>
          <p className="text-[14.5px] leading-relaxed text-foreground/75">
            Scan with your phone&apos;s camera. If the native app is installed it opens automatically; otherwise Quick Capture opens right in your browser.
          </p>
        </div>

        {/* Computer name */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-foreground/75">
            Computer name:
          </span>
          {editingLabel ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveLabel();
              }}
              className="flex items-center gap-1.5"
            >
              <Input
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                maxLength={40}
                className="h-8 w-40 bg-white border-0 rounded-full px-3 text-xs font-semibold"
                autoFocus
              />
              <Button
                type="submit"
                size="sm"
                className="h-8 rounded-full px-3 gap-1 text-xs"
              >
                <Check className="h-3.5 w-3.5" />
                Save
              </Button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setLabelDraft(label);
                setEditingLabel(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/85 hover:bg-white px-3 py-1 text-xs font-semibold text-foreground transition-colors cursor-pointer"
            >
              <span>{label}</span>
              <Pencil className="h-3 w-3 text-foreground/60" />
            </button>
          )}
        </div>

        {/* Mode selector only when both Folder and Google Drive are connected */}
        {folderConnected && gdriveConnected ? (
          <div className="space-y-1.5">
            <div className="inline-flex items-center rounded-full bg-white/80 p-1 gap-1">
              <button
                type="button"
                onClick={() => setSelectedMode('icloud')}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer',
                  effectiveMode === 'icloud'
                    ? 'bg-[#16181D] text-white'
                    : 'text-foreground/75 hover:text-foreground',
                )}
              >
                iPhone (iCloud Folder)
              </button>
              <button
                type="button"
                onClick={() => setSelectedMode('gdrive')}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer',
                  effectiveMode === 'gdrive'
                    ? 'bg-[#16181D] text-white'
                    : 'text-foreground/75 hover:text-foreground',
                )}
              >
                Android / Windows (Google Drive)
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs font-medium text-emerald-900/80">
            {effectiveMode === 'icloud'
              ? 'Pairing via iCloud Folder (best for iPhone). Using Android? Connect Google Drive above instead.'
              : 'Pairing via Google Drive (works on both iPhone and Android).'}
          </p>
        )}
      </div>
    </div>
  );
}
