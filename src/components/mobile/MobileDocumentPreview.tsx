import { useState } from 'react';
import type { SyncedAccount } from '@/lib/mobileDriveSync';

export type DocumentPreviewPayload =
  | {
      kind: 'image';
      displayName: string;
      previewUrl: string;
      base64: string;
      mimeType: string;
    }
  | {
      kind: 'file';
      displayName: string;
      previewUrl: string;
      base64: string;
      mimeType: string;
    }
  | {
      kind: 'text';
      displayName: string;
      content: string;
    };

interface MobileDocumentPreviewProps {
  payload: DocumentPreviewPayload | null;
  accounts: SyncedAccount[];
  initialAccount: string | null;
  onCancel: () => void;
  onSend: (note: string | undefined, accountHint: string | undefined) => void;
}

/**
 * Split-screen document/image/text viewer matching `ios/Shared/DocumentPreviewPanel.swift`.
 * Top ~60%: interactive image (double-tap zoom), PDF viewer, or scrollable text/email reader.
 * Bottom ~40%: warm-stone capture sheet with account chips, optional note, and Send to Inbox.
 */
export function MobileDocumentPreview({
  payload,
  accounts,
  initialAccount,
  onCancel,
  onSend,
}: MobileDocumentPreviewProps) {
  if (!payload) return null;

  const key = `${payload.kind}:${payload.displayName}:${initialAccount ?? ''}`;
  return (
    <MobileDocumentPreviewInner
      key={key}
      payload={payload}
      accounts={accounts}
      initialAccount={initialAccount}
      onCancel={onCancel}
      onSend={onSend}
    />
  );
}

function MobileDocumentPreviewInner({
  payload,
  accounts,
  initialAccount,
  onCancel,
  onSend,
}: {
  payload: DocumentPreviewPayload;
  accounts: SyncedAccount[];
  initialAccount: string | null;
  onCancel: () => void;
  onSend: (note: string | undefined, accountHint: string | undefined) => void;
}) {
  const [selectedAccount, setSelectedAccount] = useState<string | null>(initialAccount);
  const [noteText, setNoteText] = useState('');
  const [zoomed, setZoomed] = useState(false);

  const handleSubmit = () => {
    const trimmed = noteText.trim();
    onSend(trimmed || undefined, selectedAccount ?? undefined);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#FCFCFA] text-[#16181D] flex flex-col pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      role="dialog"
      aria-modal="true"
      aria-label={payload.displayName}
    >
      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 pb-3 shrink-0">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-10 rounded-full bg-[#F4F3EF] hover:bg-[#ECEAE4] px-4 py-2 text-[13.5px] font-semibold text-[#16181D] transition-colors active:scale-[0.98]"
        >
          Close
        </button>
        <h2 className="text-[16px] font-bold tracking-tight text-[#16181D] truncate">
          {payload.displayName}
        </h2>
      </div>

      {/* Top ~60%: Interactive Document / Image / Text Preview */}
      <div className="flex-1 min-h-0 px-3.5 pb-3">
        <div className="h-full w-full rounded-[24px] bg-[#F4F3EF] overflow-hidden relative">
          {payload.kind === 'image' && (
            <div
              className="h-full w-full overflow-auto flex items-center justify-center p-2"
              onDoubleClick={() => setZoomed((z) => !z)}
            >
              <img
                src={payload.previewUrl}
                alt={payload.displayName}
                onClick={() => setZoomed((z) => !z)}
                className={`rounded-2xl transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-zoom-in ${
                  zoomed ? 'scale-150 origin-center' : 'max-h-full max-w-full object-contain'
                }`}
              />
              <span className="pointer-events-none absolute bottom-2.5 right-3 rounded-full bg-[#16181D]/70 px-2.5 py-1 text-[11px] font-medium text-white">
                {zoomed ? 'Tap to fit' : 'Tap to zoom'}
              </span>
            </div>
          )}

          {payload.kind === 'file' && (
            payload.mimeType === 'application/pdf' ? (
              <iframe
                src={payload.previewUrl}
                title={payload.displayName}
                className="h-full w-full border-0 bg-white"
              />
            ) : (
              <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-[#16181D]">{payload.displayName}</p>
                <p className="text-xs text-[#474C57]">Ready to send to your Budget Tracker inbox.</p>
              </div>
            )
          )}

          {payload.kind === 'text' && (
            <div className="h-full w-full overflow-y-auto p-4">
              <pre className="whitespace-pre-wrap break-words font-sans text-[14px] leading-relaxed text-[#16181D]">
                {payload.content}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Bottom ~40%: Warm-Stone Capture Sheet */}
      <div className="shrink-0 px-3.5">
        <div className="rounded-[24px] bg-[#F4F3EF] p-4 space-y-3">
          <p className="text-[12px] text-[#474C57]">
            Optional note while reading (e.g. 48.90 electric bill) — or send as-is
          </p>

          {accounts.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedAccount(null)}
                className={`shrink-0 min-h-9 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
                  selectedAccount === null
                    ? 'bg-[#16181D] text-white'
                    : 'bg-white text-[#16181D]'
                }`}
              >
                Auto
              </button>
              {accounts.map((acc) => {
                const active = selectedAccount === acc.name;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setSelectedAccount(active ? null : acc.name)}
                    className={`shrink-0 min-h-9 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
                      active ? 'bg-[#16181D] text-white' : 'bg-white text-[#16181D]'
                    }`}
                  >
                    {acc.name}
                  </button>
                );
              })}
            </div>
          )}

          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder="Amount, merchant, or note…"
            className="w-full min-h-11 rounded-2xl bg-white px-3.5 py-2.5 text-[15px] text-[#16181D] placeholder:text-[#656B78] outline-none focus:ring-2 focus:ring-[#16181D]/20"
          />

          <button
            type="button"
            onClick={handleSubmit}
            className="w-full min-h-12 rounded-full bg-[#16181D] hover:bg-[#16181D]/90 text-white text-[15px] font-semibold transition-transform active:scale-[0.98]"
          >
            Send to Inbox
          </button>
        </div>
      </div>
    </div>
  );
}
