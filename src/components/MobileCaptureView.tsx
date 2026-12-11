import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Camera,
  Image as ImageIcon,
  ClipboardPaste,
  ArrowUp,
  CheckCircle2,
  Clock,
  RefreshCw,
  Trash2,
  Download,
  Unlink,
  Receipt,
  Share2,
  Eye,
  EyeOff,
  Paperclip,
  FileText,
  Mail,
  Mic,
  Square,
  X,
  Loader2,
  Pencil,
  AlertCircle,
  Info,
  Plus,
  Settings,
  History,
  Upload,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { MobileSetupFilesModal } from '@/components/MobileSetupFilesModal';
import { PhoneAutomationLinks } from '@/components/PhoneAutomationLinks';
import {
  listOutboxItems,
  enqueueOutboxItem,
  markOutboxItemSynced,
  markOutboxItemFailed,
  updateOutboxItem,
  deleteOutboxItem,
  clearSyncedOutboxItems,
  compressReceiptImage,
  blobToBase64,
  consumeStagedSharePayloads,
  buildInboxFileFromOutboxItem,
  type CaptureManualValues,
  type PhoneCaptureItem,
} from '@/lib/mobileOutbox';
import {
  getCachedMobileMetadata,
  saveCachedMobileMetadata,
  clearMobilePairing,
  isCaptureBeforeReconciliation,
  type PairingConfig,
  type DesktopSyncMetadata,
} from '@/lib/pairingStorage';
import { formatCurrency } from '@/lib/currency-service';
import { parseEmlContent } from '@/lib/receiptImport';
import { parseTaskPayload } from '@/lib/notificationParser';
import { SUPPORTED_CURRENCIES, type Currency, type TransactionType } from '@/lib/types';
import type { SyncAckPayload, SyncConnectionState, MobilePeerClient } from '@/lib/phoneSync';

interface MobileCaptureViewProps {
  pairing: PairingConfig;
  initialSharedText?: string | null;
  onConsumeSharedText?: () => void;
  onExitCompanionMode: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function formatRelativeSyncTime(iso?: string, nowMs = Date.now()): string | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 45) return 'Updated just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Updated ${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `Updated ${diffDay}d ago`;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatReconciliationTime(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

const AUTOMATIONS_SEEN_KEY = 'budget-tracker:automations-seen';

const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024; // 8 MB guard for WebRTC P2P transfer

export function MobileCaptureView({
  pairing,
  initialSharedText,
  onConsumeSharedText,
  onExitCompanionMode,
}: MobileCaptureViewProps) {
  const [textInput, setTextInput] = useState('');
  const [selectedAccount, setSelectedAccount] = useState<string>('');
  const [items, setItems] = useState<PhoneCaptureItem[]>([]);
  const [metadata, setMetadata] = useState<DesktopSyncMetadata | null>(() => getCachedMobileMetadata());
  const [connState, setConnState] = useState<SyncConnectionState>('connecting');
  const [processingMedia, setProcessingMedia] = useState(false);
  // Balances are hidden/masked by default for privacy in public
  const [balancesVisible, setBalancesVisible] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [setupFilesOpen, setSetupFilesOpen] = useState(false);
  const [setupFilesPlatform, setSetupFilesPlatform] = useState<'ios' | 'android' | undefined>(undefined);
  // Automations screen shows once right after pairing, before the capture panel, and on demand from the footer
  const [automationsOpen, setAutomationsOpen] = useState(() => {
    try {
      return window.localStorage.getItem(AUTOMATIONS_SEEN_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Hybrid voice recording state
  const [voiceMode, setVoiceMode] = useState<'idle' | 'speech' | 'audio'>('idle');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [recordSeconds, setRecordSeconds] = useState(0);

  // Edit modal state for verifying/fixing logged, pending, or failed OCR captures
  const [editingItem, setEditingItem] = useState<PhoneCaptureItem | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editCurrency, setEditCurrency] = useState<Currency>('CHF');
  const [editDescription, setEditDescription] = useState('');
  const [editAccount, setEditAccount] = useState('');
  const [editType, setEditType] = useState<TransactionType>('expense');
  const [editError, setEditError] = useState('');

  const clientRef = useRef<MobilePeerClient | null>(null);
  const inFlightRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const emailFileInputRef = useRef<HTMLInputElement | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const selectedAccountRef = useRef(selectedAccount);
  const connStateRef = useRef(connState);
  const metadataRef = useRef<DesktopSyncMetadata | null>(metadata);

  useEffect(() => {
    selectedAccountRef.current = selectedAccount;
  }, [selectedAccount]);

  useEffect(() => {
    connStateRef.current = connState;
  }, [connState]);

  useEffect(() => {
    metadataRef.current = metadata;
  }, [metadata]);

  // Refresh relative sync timestamp once per minute
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const refreshItems = useCallback(async () => {
    const all = await listOutboxItems();
    setItems(all);
    return all;
  }, []);

  const clearInFlight = useCallback((id?: string) => {
    const map = inFlightRef.current;
    if (id) {
      const t = map.get(id);
      if (t) clearTimeout(t);
      map.delete(id);
      return;
    }
    for (const t of map.values()) clearTimeout(t);
    map.clear();
  }, []);

  const markInFlight = useCallback((id: string) => {
    const map = inFlightRef.current;
    const prev = map.get(id);
    if (prev) clearTimeout(prev);
    // Release after 30s if an ack was lost mid-OCR or during phone sleep so retries aren't permanently blocked
    const timer = setTimeout(() => {
      map.delete(id);
    }, 30_000);
    map.set(id, timer);
  }, []);

  const flushPending = useCallback(async () => {
    const client = clientRef.current;
    if (!client) return;
    const lastReconciliationAt = metadataRef.current?.lastReconciliationAt;
    const all = await listOutboxItems();
    const queue = all.filter((i) => {
      if (inFlightRef.current.has(i.id)) return false;
      if (i.status === 'pending_update') return true;
      if (i.status !== 'pending') return false;
      // Hold back captures made before the last desktop balance reconciliation
      // until the user explicitly chooses to upload them as reconciled history or discard them.
      if (!i.importAsReconciled && isCaptureBeforeReconciliation(i.createdAt, lastReconciliationAt)) {
        return false;
      }
      return true;
    });
    for (const item of queue) {
      let sent = false;
      if (item.status === 'pending_update' && item.syncedTransactionId && item.pendingPatch) {
        sent = client.sendUpdate(item.id, item.syncedTransactionId, item.pendingPatch);
      } else {
        sent = client.sendCapture(item);
      }
      if (sent) {
        markInFlight(item.id);
      } else {
        break;
      }
    }
  }, [markInFlight]);

  // Load outbox immediately, then defer WebRTC P2P client until after first paint
  useEffect(() => {
    let active = true;
    void refreshItems();

    let rafId: number | null = null;
    let startTimer: ReturnType<typeof setTimeout> | null = null;

    const startPeerInBackground = () => {
      if (!active) return;
      void import('@/lib/phoneSync').then(({ startMobilePeerClient }) => {
        if (!active) return;
        return startMobilePeerClient({
          config: pairing,
          onStateChange: (state) => {
            if (!active) return;
            setConnState(state);
            if (state === 'connected') {
              void flushPending();
            } else if (state === 'offline') {
              clearInFlight();
            }
          },
          onMetadata: (meta) => {
            if (!active) return;
            // Update ref synchronously so `onStateChange('connected') -> flushPending()` sees fresh `lastReconciliationAt`
            metadataRef.current = meta;
            setMetadata(meta);
            setNowTick(Date.now());
          },
          onAck: (ack: SyncAckPayload) => {
            clearInFlight(ack.id);
            if (ack.status === 'needs_reconciliation_decision') {
              if (ack.lastReconciliationAt) {
                const nextMeta: DesktopSyncMetadata = {
                  ...(metadataRef.current ?? { accounts: [], baseCurrency: 'CHF' }),
                  lastReconciliationAt: ack.lastReconciliationAt,
                };
                metadataRef.current = nextMeta;
                saveCachedMobileMetadata(nextMeta);
                if (active) setMetadata(nextMeta);
              }
              void updateOutboxItem(ack.id, {
                status: 'pending',
                importAsReconciled: undefined,
                failureReason: undefined,
              }).then(() => {
                if (!active) return;
                void refreshItems();
                toast.info('Capture paused — recorded before your last balance reconciliation. Choose Upload (past) or Discard.');
              });
              return;
            }
            if (ack.status === 'unparseable') {
              const reason = ack.reason || 'Could not detect an amount';
              void markOutboxItemFailed(ack.id, reason, ack.summary).then(() => {
                if (!active) return;
                void refreshItems();
                toast.error(`Not registered: ${reason}. Tap the edit button to fix.`);
              });
              return;
            }
            void markOutboxItemSynced(ack.id, {
              summary: ack.summary,
              transactionId: ack.transactionId,
              amount: ack.amount,
              currency: ack.currency,
              description: ack.description,
              txType: ack.txType,
              accountName: ack.accountName,
              usedOcrFallback: ack.usedOcrFallback,
              wasDuplicate: ack.status === 'duplicate',
              reconciled: ack.reconciled,
            }).then(() => {
              if (!active) return;
              void refreshItems();
              if (ack.status === 'updated') {
                toast.success('Updated on desktop');
              } else if (ack.status === 'duplicate') {
                toast.info('Already logged on desktop (duplicate skipped)');
              } else if (ack.reconciled) {
                toast.success('Uploaded as past (reconciled · no cash impact)');
              }
            });
          },
          onRejected: (reason) => {
            if (!active) return;
            toast.error(`Pairing rejected: ${reason}. Scan a fresh QR code from your desktop.`);
          },
        });
      }).then((client) => {
        if (!client) return;
        if (!active) {
          client.destroy();
          return;
        }
        clientRef.current = client;
      });
    };

    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(() => {
        startTimer = setTimeout(startPeerInBackground, 0);
      });
    } else {
      startTimer = setTimeout(startPeerInBackground, 0);
    }

    return () => {
      active = false;
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      if (startTimer !== null) clearTimeout(startTimer);
      clearInFlight();
      clientRef.current?.destroy();
      clientRef.current = null;
    };
  }, [pairing, refreshItems, flushPending, clearInFlight]);

  // Clean up any active voice recording on unmount
  useEffect(() => {
    return () => {
      try {
        speechRef.current?.abort();
      } catch {
        // ignore
      }
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  // Handle incoming OS Share Sheet payload (GET query/hash)
  useEffect(() => {
    if (!initialSharedText) return;
    onConsumeSharedText?.();
    void (async () => {
      const item = await enqueueOutboxItem({
        kind: 'share',
        text: initialSharedText,
        accountHint: selectedAccountRef.current || undefined,
        previewSummary: initialSharedText.slice(0, 60),
      });
      await refreshItems();
      if (connStateRef.current === 'connected') {
        void flushPending();
        toast.success('Shared receipt sent to desktop');
      } else {
        toast.success(`Saved on phone (${item.previewSummary || 'Shared receipt'}) — open Quick Capture while desktop is open to sync`);
      }
    })();
  }, [initialSharedText, onConsumeSharedText, refreshItems, flushPending]);

  // Consume Android PWA POST multipart Web Share Target items staged by sw.js
  useEffect(() => {
    let active = true;
    void consumeStagedSharePayloads().then(async (payloads) => {
      if (!active || payloads.length === 0) return;
      let addedCount = 0;
      for (const p of payloads) {
        const textParts = [p.title, p.text, p.url].filter(Boolean).join('\n').trim();
        const hasImages = Boolean(p.images && p.images.length > 0);
        const hasFiles = Boolean(p.files && p.files.length > 0);

        if (hasImages) {
          for (const img of p.images ?? []) {
            try {
              const blob = new Blob([img.bytes], { type: img.type || 'image/jpeg' });
              const { base64, mimeType } = await compressReceiptImage(blob);
              await enqueueOutboxItem({
                kind: 'image',
                text: textParts || undefined,
                imageBase64: base64,
                imageMimeType: mimeType,
                previewSummary: textParts ? `Shared screenshot · ${textParts.slice(0, 40)}` : `Shared image (${img.name})`,
              });
              addedCount++;
            } catch {
              // skip unreadable image
            }
          }
        }

        if (hasFiles) {
          for (const doc of p.files ?? []) {
            try {
              const lowerName = (doc.name || '').toLowerCase();
              const lowerType = (doc.type || '').toLowerCase();
              const isPdf = lowerType === 'application/pdf' || lowerName.endsWith('.pdf');
              const isEml = lowerType === 'message/rfc822' || lowerName.endsWith('.eml');

              if (isPdf) {
                if (doc.bytes.byteLength > MAX_ATTACHMENT_BYTES) continue;
                const blob = new Blob([doc.bytes], { type: 'application/pdf' });
                const base64 = await blobToBase64(blob);
                await enqueueOutboxItem({
                  kind: 'file',
                  text: textParts || undefined,
                  fileBase64: base64,
                  fileMimeType: 'application/pdf',
                  fileName: doc.name || 'shared-receipt.pdf',
                  previewSummary: `Shared PDF (${doc.name || 'receipt.pdf'})`,
                });
                addedCount++;
              } else if (isEml) {
                const rawEml = new TextDecoder('utf-8').decode(doc.bytes);
                const parsedEml = parseEmlContent(rawEml);
                const emailPayload = JSON.stringify({
                  source: 'email',
                  from: parsedEml.from,
                  subject: parsedEml.subject,
                  date: parsedEml.date,
                  body: parsedEml.body,
                });
                await enqueueOutboxItem({
                  kind: 'share',
                  text: emailPayload,
                  previewSummary: `Shared email · ${(parsedEml.subject || doc.name).slice(0, 45)}`,
                });
                addedCount++;
              } else {
                const decoded = new TextDecoder('utf-8').decode(doc.bytes).trim();
                const combinedText = [decoded, textParts].filter(Boolean).join('\n').trim();
                if (!combinedText) continue;
                await enqueueOutboxItem({
                  kind: 'share',
                  text: combinedText,
                  previewSummary: `Shared file (${doc.name})`,
                });
                addedCount++;
              }
            } catch {
              // skip unreadable document
            }
          }
        }

        if (!hasImages && !hasFiles && textParts) {
          await enqueueOutboxItem({
            kind: 'share',
            text: textParts,
            previewSummary: textParts.slice(0, 60),
          });
          addedCount++;
        }
      }
      if (!active || addedCount === 0) return;
      await refreshItems();
      void flushPending();
      toast.success(
        `Captured ${addedCount} shared item${addedCount > 1 ? 's' : ''} — syncing to desktop`,
      );
    });
    return () => {
      active = false;
    };
  }, [refreshItems, flushPending]);

  const handleShareItemToFolder = useCallback(async (item: PhoneCaptureItem) => {
    try {
      const file = buildInboxFileFromOutboxItem(item);
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: 'Save to Budget Tracker Inbox',
          files: [file],
        });
        toast.success('Shared to Files — drop into BudgetTracker/inbox/');
        return;
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${file.name} — save into BudgetTracker/inbox/`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast.error('Could not share capture file.');
    }
  }, []);

  const handleSubmitText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = `${textInput} ${interimTranscript}`.trim();
    if (!cleaned) return;

    if (voiceMode === 'speech') {
      try {
        speechRef.current?.stop();
      } catch {
        // ignore
      }
      setVoiceMode('idle');
      setInterimTranscript('');
    }

    setTextInput('');
    await enqueueOutboxItem({
      kind: 'text',
      text: cleaned,
      accountHint: selectedAccount || undefined,
      previewSummary: cleaned,
    });
    await refreshItems();

    if (connState === 'connected') {
      void flushPending();
      toast.success('Sent to desktop');
    } else {
      toast.success('Saved on phone — open Quick Capture while desktop is open to sync');
    }
  };

  const handleImageBlob = useCallback(
    async (file: Blob, label = 'Receipt photo') => {
      if (processingMedia) return;
      setProcessingMedia(true);
      try {
        const { base64, mimeType } = await compressReceiptImage(file);
        const note = textInput.trim();
        if (note) setTextInput('');

        await enqueueOutboxItem({
          kind: 'image',
          text: note || undefined,
          imageBase64: base64,
          imageMimeType: mimeType,
          accountHint: selectedAccount || undefined,
          previewSummary: note ? `${label} · ${note}` : label,
        });
        await refreshItems();

        if (connState === 'connected') {
          void flushPending();
          toast.success(`${label} sent to desktop`);
        } else {
          toast.success(`${label} saved on phone — open Quick Capture while desktop is open to sync`);
        }
      } catch {
        toast.error('Could not process that image. Try again.');
      } finally {
        setProcessingMedia(false);
      }
    },
    [processingMedia, textInput, selectedAccount, refreshItems, connState, flushPending],
  );

  const handlePdfFile = useCallback(
    async (file: File) => {
      if (processingMedia) return;
      if (file.size > MAX_ATTACHMENT_BYTES) {
        toast.error('PDF is larger than 8 MB. Try a smaller file or screenshot.');
        return;
      }
      setProcessingMedia(true);
      try {
        const base64 = await blobToBase64(file);
        const note = textInput.trim();
        if (note) setTextInput('');
        const label = file.name || 'PDF receipt';

        await enqueueOutboxItem({
          kind: 'file',
          text: note || undefined,
          fileBase64: base64,
          fileMimeType: file.type || 'application/pdf',
          fileName: label,
          accountHint: selectedAccount || undefined,
          previewSummary: note ? `${label} · ${note}` : label,
        });
        await refreshItems();

        if (connState === 'connected') {
          void flushPending();
          toast.success('PDF sent to desktop for parsing');
        } else {
          toast.success('PDF saved on phone — open Quick Capture while desktop is open to sync');
        }
      } catch {
        toast.error('Could not read that PDF file.');
      } finally {
        setProcessingMedia(false);
      }
    },
    [processingMedia, textInput, selectedAccount, refreshItems, connState, flushPending],
  );

  const handleEmailOrTextFile = useCallback(
    async (file: File) => {
      if (processingMedia) return;
      if (file.size > MAX_ATTACHMENT_BYTES) {
        toast.error('File is larger than 8 MB.');
        return;
      }
      setProcessingMedia(true);
      try {
        const raw = await file.text();
        if (!raw.trim()) {
          toast.error('That file appears to be empty.');
          return;
        }
        const parsedEml = parseEmlContent(raw);
        const payload = JSON.stringify({
          source: 'email',
          from: parsedEml.from,
          subject: parsedEml.subject || file.name,
          date: parsedEml.date,
          body: parsedEml.body.slice(0, 12_000),
        });
        const label = parsedEml.subject?.trim() || file.name || 'Email receipt';

        await enqueueOutboxItem({
          kind: 'share',
          text: payload,
          fileName: file.name,
          accountHint: selectedAccount || undefined,
          previewSummary: label.slice(0, 64),
        });
        await refreshItems();

        if (connState === 'connected') {
          void flushPending();
          toast.success('Email receipt sent to desktop');
        } else {
          toast.success('Email receipt saved on phone — open Quick Capture while desktop is open to sync');
        }
      } catch {
        toast.error('Could not read that file.');
      } finally {
        setProcessingMedia(false);
      }
    },
    [processingMedia, selectedAccount, refreshItems, connState, flushPending],
  );

  // Support global paste of copied screenshots (long-press Paste or Cmd/Ctrl+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      for (const item of clipItems) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleImageBlob(blob, 'Pasted screenshot');
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleImageBlob]);

  const handlePasteFromClipboard = async () => {
    if (processingMedia) return;
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      textInputRef.current?.focus();
      toast.info('Long-press the input box below and tap Paste.');
      return;
    }

    try {
      if (typeof navigator.clipboard.read === 'function') {
        const clipboardItems = await navigator.clipboard.read();
        for (const clipItem of clipboardItems) {
          const imageType = clipItem.types.find(t => t.startsWith('image/'));
          if (imageType) {
            const blob = await clipItem.getType(imageType);
            await handleImageBlob(blob, 'Pasted screenshot');
            return;
          }
        }
        // Text populates the composer below for review before sending
        for (const clipItem of clipboardItems) {
          if (clipItem.types.includes('text/plain')) {
            const textBlob = await clipItem.getType('text/plain');
            const text = (await textBlob.text()).trim();
            if (text) {
              setTextInput(text);
              requestAnimationFrame(() => textInputRef.current?.focus());
              toast.success('Pasted text — tap send when ready');
              return;
            }
          }
        }
        toast.info('Clipboard is empty.');
        return;
      }

      if (typeof navigator.clipboard.readText === 'function') {
        const text = (await navigator.clipboard.readText()).trim();
        if (text) {
          setTextInput(text);
          requestAnimationFrame(() => textInputRef.current?.focus());
          toast.success('Pasted text — tap send when ready');
          return;
        }
      }
      textInputRef.current?.focus();
      toast.info('Long-press the input box below and tap Paste.');
    } catch {
      textInputRef.current?.focus();
      toast.info('Long-press the input box below and tap Paste.');
    }
  };

  // Hybrid Voice Recording: Web Speech API live dictation -> MediaRecorder audio fallback
  const stopVoiceCapture = useCallback(() => {
    if (voiceMode === 'speech') {
      try {
        speechRef.current?.stop();
      } catch {
        // ignore
      }
      setVoiceMode('idle');
      setInterimTranscript('');
      return;
    }
    if (voiceMode === 'audio') {
      if (recordTimerRef.current) {
        clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      setVoiceMode('idle');
    }
  }, [voiceMode]);

  const startAudioRecorderFallback = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      toast.error('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const preferredMime =
        typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        mediaStreamRef.current = null;
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        if (chunks.length === 0) return;

        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunks, { type: mimeType });
        void (async () => {
          setProcessingMedia(true);
          try {
            const base64 = await blobToBase64(blob);
            await enqueueOutboxItem({
              kind: 'audio',
              fileBase64: base64,
              fileMimeType: mimeType,
              fileName: `voice_${Date.now()}.${mimeType.includes('mp4') ? 'm4a' : 'webm'}`,
              accountHint: selectedAccountRef.current || undefined,
              previewSummary: 'Voice note',
            });
            await refreshItems();
            if (connStateRef.current === 'connected') {
              void flushPending();
              toast.success('Voice note sent to desktop');
            } else {
              toast.success('Voice note saved on phone — open Quick Capture while desktop is open to sync');
            }
          } catch {
            toast.error('Could not save voice recording.');
          } finally {
            setProcessingMedia(false);
          }
        })();
      };

      setRecordSeconds(0);
      setVoiceMode('audio');
      recorder.start();
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds(s => s + 1);
      }, 1000);
    } catch {
      toast.error('Microphone permission denied.');
    }
  }, [refreshItems, flushPending]);

  const handleToggleVoice = useCallback(() => {
    if (voiceMode !== 'idle') {
      stopVoiceCapture();
      return;
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (SpeechCtor) {
      try {
        const recognition = new SpeechCtor();
        recognition.lang = typeof navigator !== 'undefined' ? navigator.language || 'en-US' : 'en-US';
        recognition.continuous = false;
        recognition.interimResults = true;

        recognition.onresult = (event) => {
          let finalChunk = '';
          let interimChunk = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            const text = result[0]?.transcript ?? '';
            if (result.isFinal) {
              finalChunk += text;
            } else {
              interimChunk += text;
            }
          }
          if (finalChunk.trim()) {
            setTextInput(prev => (prev.trim() ? `${prev.trim()} ${finalChunk.trim()}` : finalChunk.trim()));
          }
          setInterimTranscript(interimChunk);
        };

        recognition.onerror = (event) => {
          setVoiceMode('idle');
          setInterimTranscript('');
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            toast.error('Microphone permission denied.');
          } else if (event.error && event.error !== 'no-speech' && event.error !== 'aborted') {
            // Fall back to MediaRecorder if speech service fails
            void startAudioRecorderFallback();
          }
        };

        recognition.onend = () => {
          setVoiceMode('idle');
          setInterimTranscript('');
          requestAnimationFrame(() => textInputRef.current?.focus());
        };

        speechRef.current = recognition;
        setInterimTranscript('');
        setVoiceMode('speech');
        recognition.start();
        return;
      } catch {
        // Fall through to MediaRecorder fallback
      }
    }

    void startAudioRecorderFallback();
  }, [voiceMode, stopVoiceCapture, startAudioRecorderFallback]);

  const clearPairingHashFromUrl = () => {
    if (typeof window !== 'undefined' && window.location.hash.includes('pair=')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    if (typeof document !== 'undefined') {
      document.title = 'Budget Tracker';
    }
  };

  const handleUnpair = () => {
    clearMobilePairing();
    clearPairingHashFromUrl();
    toast.info('Unpaired from desktop');
    onExitCompanionMode();
  };

  const closeAutomations = () => {
    try {
      window.localStorage.setItem(AUTOMATIONS_SEEN_KEY, '1');
    } catch {
      /* storage unavailable */
    }
    setAutomationsOpen(false);
  };

  const lastReconciliationAt = metadata?.lastReconciliationAt;
  const isItemHeldPreReconciliation = useCallback(
    (item: PhoneCaptureItem) =>
      item.status === 'pending' &&
      !item.importAsReconciled &&
      isCaptureBeforeReconciliation(item.createdAt, lastReconciliationAt),
    [lastReconciliationAt],
  );
  const preReconciliationItems = useMemo(
    () => items.filter(isItemHeldPreReconciliation),
    [items, isItemHeldPreReconciliation],
  );
  const preReconciliationLabel = useMemo(
    () => formatReconciliationTime(lastReconciliationAt),
    [lastReconciliationAt],
  );

  const pendingCount = items.filter(
    i => (i.status === 'pending' || i.status === 'pending_update') && !isItemHeldPreReconciliation(i),
  ).length;
  const failedCount = items.filter(i => i.status === 'failed').length;
  const syncedCount = items.filter(i => i.status === 'synced').length;

  const handleUploadPreReconciliationItem = useCallback(async (item: PhoneCaptureItem) => {
    clearInFlight(item.id);
    await updateOutboxItem(item.id, {
      status: 'pending',
      importAsReconciled: true,
      failureReason: undefined,
    });
    await refreshItems();
    if (connStateRef.current === 'connected') {
      void flushPending();
      toast.success('Uploading as past (reconciled · no cash impact)…');
    } else {
      toast.info('Marked to upload as past once desktop connects');
    }
  }, [clearInFlight, flushPending, refreshItems]);

  const handleUploadAllPreReconciliation = useCallback(async () => {
    if (preReconciliationItems.length === 0) return;
    for (const item of preReconciliationItems) {
      clearInFlight(item.id);
      await updateOutboxItem(item.id, {
        status: 'pending',
        importAsReconciled: true,
        failureReason: undefined,
      });
    }
    await refreshItems();
    if (connStateRef.current === 'connected') {
      void flushPending();
      toast.success(
        `Uploading ${preReconciliationItems.length} past capture${preReconciliationItems.length === 1 ? '' : 's'} (reconciled · no cash impact)…`,
      );
    } else {
      toast.info(
        `Marked ${preReconciliationItems.length} capture${preReconciliationItems.length === 1 ? '' : 's'} to upload as past once desktop connects`,
      );
    }
  }, [preReconciliationItems, clearInFlight, flushPending, refreshItems]);

  const handleDiscardAllPreReconciliation = useCallback(async () => {
    if (preReconciliationItems.length === 0) return;
    const count = preReconciliationItems.length;
    for (const item of preReconciliationItems) {
      clearInFlight(item.id);
      await deleteOutboxItem(item.id);
    }
    await refreshItems();
    toast.info(`Discarded ${count} pre-reconciliation capture${count === 1 ? '' : 's'}`);
  }, [preReconciliationItems, clearInFlight, refreshItems]);

  const visibleAccounts = useMemo(() => {
    const all = metadata?.accounts ?? [];
    return all.filter(a => !a.excludeFromProjection);
  }, [metadata]);

  const baseCurrency = metadata?.baseCurrency ?? 'CHF';

  const openEditModal = useCallback((item: PhoneCaptureItem) => {
    const source = item.pendingPatch ?? item.manualOverride;
    let initialAmount = source?.amount ?? item.loggedAmount;
    let initialCurrency: Currency = source?.currency ?? item.loggedCurrency ?? baseCurrency;
    let initialDescription =
      source?.description ??
      item.loggedDescription ??
      (item.kind === 'text' ? (item.text ?? '') : (item.text ?? ''));
    let initialType: TransactionType = source?.type ?? item.loggedType ?? 'expense';

    // If we don't have structured values yet (e.g. pending text capture), try parsing locally to prefill
    if (initialAmount === undefined && item.text?.trim()) {
      const parsed = parseTaskPayload(item.text, { defaultCurrency: baseCurrency, accounts: [] });
      if (parsed && parsed.amount > 0) {
        initialAmount = parsed.amount;
        initialCurrency = parsed.currency;
        initialDescription = parsed.description;
        initialType = parsed.type;
      }
    }

    setEditAmount(initialAmount !== undefined && initialAmount > 0 ? String(initialAmount) : '');
    setEditCurrency(initialCurrency);
    setEditDescription(initialDescription);
    setEditAccount(source?.accountHint ?? item.loggedAccountName ?? item.accountHint ?? '');
    setEditType(initialType);
    setEditError('');
    setEditingItem(item);
  }, [baseCurrency]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    const normalizedAmount = Number(editAmount.trim().replace(',', '.'));
    if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
      setEditError('Please enter a valid amount greater than 0.');
      return;
    }

    const roundedAmount = Math.round(normalizedAmount * 100) / 100;
    const cleanedDesc = editDescription.trim() || 'Receipt expense';
    const values: CaptureManualValues = {
      amount: roundedAmount,
      currency: editCurrency,
      description: cleanedDesc,
      type: editType,
      accountHint: editAccount,
    };
    const formattedAmt = formatCurrency(roundedAmount, editCurrency);
    const summary = `${cleanedDesc} (${formattedAmt})`;

    clearInFlight(editingItem.id);

    if (
      (editingItem.status === 'synced' || editingItem.status === 'pending_update') &&
      editingItem.syncedTransactionId
    ) {
      await updateOutboxItem(editingItem.id, {
        status: 'pending_update',
        pendingPatch: values,
        loggedAmount: roundedAmount,
        loggedCurrency: editCurrency,
        loggedDescription: cleanedDesc,
        loggedType: editType,
        loggedAccountName: editAccount || undefined,
        accountHint: editAccount || undefined,
        previewSummary: summary,
      });
      await refreshItems();
      setEditingItem(null);

      if (connStateRef.current === 'connected') {
        void flushPending();
        toast.success('Sending edit to desktop…');
      } else {
        toast.success('Edit saved on phone — keep Quick Capture open while desktop is open to sync');
      }
      return;
    }

    // Pending, failed OCR, duplicate, or legacy synced item without transactionId -> re-queue with explicit values
    const isPreReconciliation = isCaptureBeforeReconciliation(
      editingItem.createdAt,
      metadataRef.current?.lastReconciliationAt,
    );
    const keepPaused =
      editingItem.status === 'pending' && isPreReconciliation && !editingItem.importAsReconciled;
    const preserveReconciled =
      !keepPaused && Boolean(editingItem.importAsReconciled || editingItem.loggedReconciled || isPreReconciliation);

    await updateOutboxItem(editingItem.id, {
      status: 'pending',
      manualOverride: values,
      loggedAmount: roundedAmount,
      loggedCurrency: editCurrency,
      loggedDescription: cleanedDesc,
      loggedType: editType,
      loggedAccountName: editAccount || undefined,
      accountHint: editAccount || undefined,
      wasDuplicate: false,
      forceLog: editingItem.wasDuplicate ? true : undefined,
      importAsReconciled: preserveReconciled ? true : undefined,
      failureReason: undefined,
      previewSummary: summary,
    });
    await refreshItems();
    setEditingItem(null);

    if (keepPaused) {
      toast.success('Saved on phone — tap Upload (past) when ready to send without changing current cash');
    } else if (connStateRef.current === 'connected') {
      void flushPending();
      toast.success(
        preserveReconciled
          ? 'Sending past expense (reconciled · no cash impact)…'
          : 'Sending updated expense to desktop…',
      );
    } else {
      toast.success('Saved on phone — keep Quick Capture open while desktop is open to sync');
    }
  };

  const handleForceLogDuplicate = useCallback(async (item: PhoneCaptureItem) => {
    const amount = item.loggedAmount ?? item.manualOverride?.amount;
    if (!amount || amount <= 0) {
      openEditModal(item);
      return;
    }
    const currency: Currency = item.loggedCurrency ?? item.manualOverride?.currency ?? baseCurrency;
    const description =
      item.loggedDescription?.trim() ||
      item.manualOverride?.description?.trim() ||
      item.previewSummary?.replace(/\s*\(duplicate skipped\)\s*$/i, '').trim() ||
      item.text?.trim() ||
      'Expense';
    const type: TransactionType = item.loggedType ?? item.manualOverride?.type ?? 'expense';
    const accountHint = item.loggedAccountName ?? item.manualOverride?.accountHint ?? item.accountHint;

    const values: CaptureManualValues = {
      amount: Math.round(amount * 100) / 100,
      currency,
      description,
      type,
      accountHint,
    };

    const shouldUploadReconciled = Boolean(
      item.importAsReconciled ||
        item.loggedReconciled ||
        isCaptureBeforeReconciliation(item.createdAt, metadataRef.current?.lastReconciliationAt),
    );

    clearInFlight(item.id);
    await updateOutboxItem(item.id, {
      status: 'pending',
      wasDuplicate: false,
      forceLog: true,
      importAsReconciled: shouldUploadReconciled ? true : undefined,
      syncedTransactionId: undefined,
      manualOverride: values,
      previewSummary: `${description} (${formatCurrency(values.amount, currency)})`,
    });
    await refreshItems();

    if (connStateRef.current === 'connected') {
      void flushPending();
      toast.success(
        shouldUploadReconciled
          ? 'Logging past expense on desktop (reconciled · no cash impact)…'
          : 'Logging anyway on desktop…',
      );
    } else {
      toast.success('Queued to log anyway — open Quick Capture while desktop is open to sync');
    }
  }, [baseCurrency, clearInFlight, flushPending, openEditModal, refreshItems]);
  const hasBalanceData = typeof metadata?.visibleTotalInBase === 'number' || visibleAccounts.some(a => typeof a.balance === 'number');
  const visibleTotalInBase = useMemo(() => {
    if (typeof metadata?.visibleTotalInBase === 'number') {
      return metadata.visibleTotalInBase;
    }
    return visibleAccounts.reduce((sum, a) => sum + (a.balanceInBase ?? a.balance ?? 0), 0);
  }, [metadata, visibleAccounts]);

  const syncFreshnessLabel = useMemo(() => {
    if (connState === 'connected' && metadata?.updatedAt) {
      const rel = formatRelativeSyncTime(metadata.updatedAt, nowTick);
      return rel === 'Updated just now' ? 'Live' : rel;
    }
    return formatRelativeSyncTime(metadata?.updatedAt, nowTick);
  }, [connState, metadata, nowTick]);

  const displayTextValue = interimTranscript
    ? (textInput.trim() ? `${textInput.trim()} ${interimTranscript}` : interimTranscript)
    : textInput;

  const renderItemIcon = (item: PhoneCaptureItem) => {
    if (item.kind === 'image') return <Camera className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
    if (item.kind === 'file') return <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
    if (item.kind === 'audio') return <Mic className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
    if (item.kind === 'share') return <Mail className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
    return <Receipt className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
  };

  if (automationsOpen) {
    return (
      <div className="min-h-dvh bg-background text-foreground flex flex-col touch-manipulation">
        <main className="flex-1 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-6 max-w-md w-full mx-auto space-y-5">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight">Phone automations</h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Optional. Install the ones you want, then come back to Quick Capture.
            </p>
          </div>
          <PhoneAutomationLinks
            onOpenTemplateFiles={(platform) => {
              setSetupFilesPlatform(platform);
              setSetupFilesOpen(true);
            }}
          />
        </main>
        <footer className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
          <div className="max-w-md mx-auto">
            <Button type="button" className="w-full min-h-11 rounded-full" onClick={closeAutomations}>
              Continue to Quick Capture
            </Button>
          </div>
        </footer>
        <MobileSetupFilesModal
          open={setupFilesOpen}
          onClose={() => setSetupFilesOpen(false)}
          metadata={metadata}
          initialPlatform={setupFilesPlatform}
        />
        <Toaster position="top-center" richColors />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col touch-manipulation">
      {/* Minimal Borderless Sticky Header */}
      <header className="sticky top-0 z-20 bg-background/85 backdrop-blur-md px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div className="max-w-md mx-auto flex items-center justify-between gap-2">
          <h1 className="text-lg font-bold tracking-tight text-foreground truncate">
            Quick Capture
          </h1>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => clientRef.current?.reconnectNow()}
              className={`min-h-9 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                connState === 'connected'
                  ? 'bg-emerald-50 text-emerald-800'
                  : connState === 'connecting'
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-card text-muted-foreground'
              }`}
              title="Tap to reconnect"
            >
              {connState === 'connected' ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  <span>Live</span>
                </>
              ) : connState === 'connecting' ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Connecting</span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-muted-foreground/50" />
                  <span>Offline</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSetupFilesOpen(true)}
              className="h-11 w-11 -mr-1.5 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-card transition-colors"
              aria-label="Setup files and automation downloads"
              title="Setup files & automation downloads"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pt-2 pb-6 max-w-md w-full mx-auto space-y-4">
        {/* Pastel Sky Balance Hero (Masked by default for public privacy) */}
        <section className="rounded-3xl bg-sky-50/85 p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-foreground/65">
                Remaining balance
              </span>
              {syncFreshnessLabel && (
                <>
                  <span className="text-foreground/35 text-xs">·</span>
                  <span className="text-xs text-foreground/65 truncate">{syncFreshnessLabel}</span>
                </>
              )}
            </div>

            {hasBalanceData && (
              <button
                type="button"
                onClick={() => setBalancesVisible(v => !v)}
                className="h-11 w-11 -mr-2 -my-2 rounded-full flex items-center justify-center text-foreground/70 hover:text-foreground hover:bg-white/70 transition-colors"
                aria-label={balancesVisible ? 'Hide balances' : 'Reveal balances'}
                title={balancesVisible ? 'Hide balances' : 'Reveal balances'}
              >
                {balancesVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            )}
          </div>

          <div className="mt-2">
            {hasBalanceData ? (
              <button
                type="button"
                onClick={() => setBalancesVisible(v => !v)}
                className="group text-left focus:outline-none min-h-11 flex items-center"
                title={balancesVisible ? 'Tap to mask' : 'Tap to reveal'}
              >
                {balancesVisible ? (
                  <p
                    className={`text-[30px] leading-tight font-bold tracking-tight tabular-nums ${
                      visibleTotalInBase < 0 ? 'text-rose-700' : 'text-foreground'
                    }`}
                  >
                    {formatCurrency(visibleTotalInBase, baseCurrency)}
                  </p>
                ) : (
                  <p className="text-[30px] leading-tight font-bold tracking-tight tabular-nums flex items-baseline gap-2">
                    <span className="tracking-widest text-foreground/85">•••••</span>
                    <span className="text-sm font-semibold text-foreground/65">{baseCurrency}</span>
                  </p>
                )}
              </button>
            ) : (
              <p className="text-sm text-foreground/70 py-1">
                {connState === 'connected' ? 'Syncing balances…' : 'Open desktop to sync balances'}
              </p>
            )}
          </div>

          {/* Visible Account Pills (Balance + 1-Tap Target Account Selector) */}
          {visibleAccounts.length > 0 && (
            <div className="mt-4 pt-3.5 border-t border-black/[0.06] flex items-center gap-2 overflow-x-auto pb-0.5">
              {visibleAccounts.map((acc) => {
                const active = selectedAccount === acc.name;
                const hasNativeBalance = typeof acc.balance === 'number';
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setSelectedAccount(active ? '' : acc.name)}
                    className={`shrink-0 min-h-9 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition-all ${
                      active
                        ? 'bg-foreground text-background shadow-xs'
                        : 'bg-white/85 text-foreground hover:bg-white'
                    }`}
                    title={active ? 'Tap to use automatic account matching' : `Tag next capture to ${acc.name}`}
                  >
                    <span className="font-semibold">{acc.name}</span>
                    {hasNativeBalance && (
                      <span
                        className={`text-xs tabular-nums ${
                          active ? 'text-background/75' : 'text-foreground/65'
                        }`}
                      >
                        {balancesVisible ? formatCurrency(acc.balance!, acc.currency) : '•••'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Primary Hero Actions: Snap Receipt & Paste Image / Text */}
        <section className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={processingMedia}
            onClick={() => cameraInputRef.current?.click()}
            className="min-h-[124px] rounded-3xl bg-foreground text-background hover:bg-foreground/92 active:scale-[0.98] disabled:opacity-60 transition-all p-5 flex flex-col items-start justify-between text-left"
          >
            <div className="h-10 w-10 rounded-2xl bg-white/14 flex items-center justify-center">
              {processingMedia ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Camera className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="text-[15px] font-semibold leading-tight">
                {processingMedia ? 'Working…' : 'Snap Receipt'}
              </div>
              <div className="text-xs text-background/75 mt-0.5">Camera</div>
            </div>
          </button>

          <button
            type="button"
            disabled={processingMedia}
            onClick={() => void handlePasteFromClipboard()}
            className="min-h-[124px] rounded-3xl bg-card hover:bg-accent/70 active:scale-[0.98] disabled:opacity-60 transition-all p-5 flex flex-col items-start justify-between text-left"
          >
            <div className="h-10 w-10 rounded-2xl bg-white flex items-center justify-center text-foreground">
              <ClipboardPaste className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[15px] font-semibold leading-tight text-foreground">Paste</div>
              <div className="text-xs text-muted-foreground mt-0.5">Image or text</div>
            </div>
          </button>
        </section>

        {/* Calm Warm-Stone Composer: Type, Voice Record & Attachments */}
        <form onSubmit={(e) => void handleSubmitText(e)} className="space-y-2">
          <div className="rounded-3xl bg-card focus-within:ring-2 focus-within:ring-ring/25 transition-all overflow-hidden">
            {/* Active account tag indicator (only when a specific account pill is selected) */}
            {selectedAccount && (
              <div className="px-4 pt-2.5 pb-0.5 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Logging to <strong className="font-semibold text-foreground">{selectedAccount}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedAccount('')}
                  className="inline-flex items-center gap-0.5 font-medium hover:text-foreground transition-colors"
                >
                  <span>Auto</span>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Live Recording Strip */}
            {voiceMode !== 'idle' && (
              <div className="px-4 py-2 bg-rose-50 flex items-center justify-between text-xs text-rose-800">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2 w-2 rounded-full bg-rose-600 animate-pulse shrink-0" />
                  <span className="font-semibold truncate">
                    {voiceMode === 'speech' ? 'Listening…' : `Recording ${formatDuration(recordSeconds)}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={stopVoiceCapture}
                  className="text-xs font-semibold uppercase tracking-wide hover:underline shrink-0"
                >
                  Stop
                </button>
              </div>
            )}

            <div className="flex items-center gap-1 p-1.5">
              {/* Attachments Popover: Gallery, PDF, EML/Text */}
              <Popover open={attachMenuOpen} onOpenChange={setAttachMenuOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    disabled={processingMedia}
                    className="h-11 w-11 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-white/75 transition-colors shrink-0 disabled:opacity-50"
                    aria-label="Attach photo, PDF, or email file"
                    title="Attach photo, PDF, or email file"
                  >
                    <Paperclip className="h-4 w-4" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" side="top" sideOffset={8} className="w-56 p-1.5 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      galleryInputRef.current?.click();
                    }}
                    className="w-full min-h-11 flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium hover:bg-card transition-colors text-left"
                  >
                    <ImageIcon className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div>
                      <div>Photo Library</div>
                      <div className="text-[11px] font-normal text-muted-foreground">Receipt or screenshot</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      pdfInputRef.current?.click();
                    }}
                    className="w-full min-h-11 flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium hover:bg-card transition-colors text-left"
                  >
                    <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div>
                      <div>PDF Receipt</div>
                      <div className="text-[11px] font-normal text-muted-foreground">Invoice or bill (.pdf)</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      emailFileInputRef.current?.click();
                    }}
                    className="w-full min-h-11 flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium hover:bg-card transition-colors text-left"
                  >
                    <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div>
                      <div>Email / Text File</div>
                      <div className="text-[11px] font-normal text-muted-foreground">.eml, .txt, or .html</div>
                    </div>
                  </button>
                </PopoverContent>
              </Popover>

              <input
                ref={textInputRef}
                type="text"
                inputMode="text"
                value={displayTextValue}
                onChange={(e) => {
                  setInterimTranscript('');
                  setTextInput(e.target.value);
                }}
                placeholder={`12.50 coffee, 45 ${baseCurrency} coop…`}
                className="flex-1 min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground py-2 px-1"
                autoComplete="off"
              />

              {/* Hybrid Voice Record Button */}
              <button
                type="button"
                disabled={processingMedia}
                onClick={handleToggleVoice}
                className={`h-11 w-11 rounded-full flex items-center justify-center transition-colors shrink-0 disabled:opacity-50 ${
                  voiceMode !== 'idle'
                    ? 'bg-rose-100 text-rose-700'
                    : 'text-muted-foreground hover:text-foreground hover:bg-white/75'
                }`}
                aria-label={voiceMode !== 'idle' ? 'Stop voice recording' : 'Record voice note'}
                title={voiceMode !== 'idle' ? 'Stop voice recording' : 'Dictate or record voice note'}
              >
                {voiceMode !== 'idle' ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-4 w-4" />}
              </button>

              {/* Send Button */}
              <button
                type="submit"
                disabled={!displayTextValue.trim()}
                className="h-10 w-10 rounded-full bg-foreground text-background hover:bg-foreground/90 active:scale-[0.96] disabled:opacity-25 flex items-center justify-center transition-all shrink-0"
                aria-label="Send transaction"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Hidden File Inputs */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImageBlob(f, 'Receipt photo');
              e.target.value = '';
            }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImageBlob(f, 'Gallery photo');
              e.target.value = '';
            }}
          />
          <input
            ref={pdfInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handlePdfFile(f);
              e.target.value = '';
            }}
          />
          <input
            ref={emailFileInputRef}
            type="file"
            accept=".eml,.txt,.html,message/rfc822,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleEmailOrTextFile(f);
              e.target.value = '';
            }}
          />
        </form>

        {/* Pre-Reconciliation Review Banner */}
        {preReconciliationItems.length > 0 && (
          <div className="rounded-3xl bg-amber-50/95 p-4 space-y-3 text-xs text-amber-950">
            <div className="flex items-start gap-2.5">
              <History className="h-4 w-4 shrink-0 mt-0.5 text-amber-800" />
              <div className="space-y-0.5 leading-snug">
                <p className="font-semibold text-foreground">
                  {preReconciliationItems.length}{' '}
                  {preReconciliationItems.length === 1 ? 'capture is' : 'captures are'} from before your last balance reconciliation
                  {preReconciliationLabel ? ` (${preReconciliationLabel})` : ''}
                </p>
                <p className="text-foreground/75">
                  Paused so they won&apos;t change your current cash. Discard them or upload as past (reconciled) history whenever you&apos;re ready.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                type="button"
                size="sm"
                variant="default"
                className="min-h-9 text-xs gap-1.5"
                disabled={connState !== 'connected'}
                onClick={() => void handleUploadAllPreReconciliation()}
                title={
                  connState === 'connected'
                    ? 'Upload all paused captures as reconciled history (no change to current cash)'
                    : 'Connect to desktop to upload'
                }
              >
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {connState === 'connected'
                    ? `Upload ${preReconciliationItems.length > 1 ? 'all ' : ''}as past (no cash impact)`
                    : 'Connect desktop to upload'}
                </span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="min-h-9 text-xs gap-1 bg-white/85 text-rose-700 hover:bg-white hover:text-rose-800"
                onClick={() => void handleDiscardAllPreReconciliation()}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Discard {preReconciliationItems.length > 1 ? 'all' : ''}</span>
              </Button>
            </div>
          </div>
        )}

        {/* Offline Queue Banner */}
        {pendingCount > 0 && connState !== 'connected' && (
          <div className="rounded-3xl bg-amber-50/90 px-4 py-3 flex items-center justify-between gap-2 text-xs text-amber-950">
            <div className="flex items-start gap-2 min-w-0">
              <Clock className="h-4 w-4 shrink-0 mt-0.5 text-amber-800" />
              <span className="leading-snug">
                <strong>{pendingCount}</strong> queued on phone — keep this page open while desktop is open to sync (or tap Share to save to Vault Inbox).
              </span>
            </div>
            <Button
              type="button"
              size="xs"
              variant="secondary"
              className="bg-white/85 hover:bg-white shrink-0"
              onClick={() => clientRef.current?.reconnectNow()}
            >
              Retry
            </Button>
          </div>
        )}

        {/* Unregistered / Failed OCR Banner */}
        {failedCount > 0 && (
          <div className="rounded-3xl bg-rose-50/95 px-4 py-3 flex items-center gap-2.5 text-xs text-rose-900">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-700" />
            <span className="leading-snug">
              <strong>{failedCount}</strong> {failedCount === 1 ? 'capture was' : 'captures were'} not registered — tap the pencil icon to enter the amount.
            </span>
          </div>
        )}

        {/* Recent Captures */}
        <section className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Recent {items.length > 0 ? `(${items.length})` : ''}
              </h2>
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="h-7 w-7 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-card transition-colors"
                    aria-label="How duplicate detection works"
                    title="How duplicate detection works"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" side="top" sideOffset={6} className="w-72 p-4 rounded-2xl text-xs space-y-2">
                  <p className="font-semibold text-foreground">How duplicates are detected</p>
                  <p className="text-muted-foreground leading-relaxed">
                    Desktop automatically skips a capture if it matches an existing logged transaction:
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-muted-foreground leading-snug">
                    <li>Exact same photo, file, or capture sent twice.</li>
                    <li>Same day, same amount &amp; currency, and matching merchant name.</li>
                    <li>Same amount &amp; currency within 15 minutes across channels (e.g. Apple Pay + receipt photo).</li>
                  </ul>
                  <p className="text-muted-foreground leading-relaxed pt-0.5">
                    If a real repeat purchase was skipped, tap <strong className="text-foreground font-semibold">Log anyway</strong> next to the pencil icon.
                  </p>
                </PopoverContent>
              </Popover>
            </div>
            {syncedCount > 0 && (
              <button
                type="button"
                onClick={() => void clearSyncedOutboxItems().then(() => refreshItems())}
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Clear synced
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <p className="text-xs text-muted-foreground px-1 py-2 leading-relaxed">
              No recent captures yet. Snap a receipt, paste a screenshot, or type/dictate an expense above.
            </p>
          ) : (
            <div className="rounded-3xl bg-card divide-y divide-black/[0.05] overflow-hidden">
              {items.map((item) => {
                const effectiveAmount =
                  item.pendingPatch?.amount ?? item.manualOverride?.amount ?? item.loggedAmount;
                const effectiveCurrency =
                  item.pendingPatch?.currency ?? item.manualOverride?.currency ?? item.loggedCurrency ?? baseCurrency;
                const effectiveTitle =
                  item.pendingPatch?.description ??
                  item.manualOverride?.description ??
                  item.loggedDescription ??
                  item.previewSummary ??
                  item.text ??
                  'Receipt capture';
                const effectiveAccount =
                  item.pendingPatch?.accountHint ??
                  item.manualOverride?.accountHint ??
                  item.loggedAccountName ??
                  item.accountHint;

                const isHeldPreReconciliation = isItemHeldPreReconciliation(item);

                return (
                  <div
                    key={item.id}
                    className={`px-4 py-3 flex items-center justify-between gap-2.5 ${
                      item.status === 'failed'
                        ? 'bg-rose-50/75'
                        : isHeldPreReconciliation
                          ? 'bg-amber-50/75'
                          : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {item.status === 'synced' && item.wasDuplicate ? (
                        <AlertCircle className="h-4 w-4 text-amber-700 shrink-0" />
                      ) : item.status === 'synced' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                      ) : item.status === 'failed' ? (
                        <AlertCircle className="h-4 w-4 text-rose-700 shrink-0" />
                      ) : isHeldPreReconciliation ? (
                        <History className="h-4 w-4 text-amber-800 shrink-0" />
                      ) : (
                        <Clock className="h-4 w-4 text-amber-700 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {renderItemIcon(item)}
                          <span className="text-sm font-medium truncate">{effectiveTitle}</span>
                          {typeof effectiveAmount === 'number' && effectiveAmount > 0 && (
                            <span className="shrink-0 rounded-full bg-white/85 px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground">
                              {formatCurrency(effectiveAmount, effectiveCurrency)}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-xs flex items-center gap-1.5 mt-0.5 truncate ${
                            item.status === 'failed'
                              ? 'text-rose-700 font-medium'
                              : isHeldPreReconciliation
                                ? 'text-amber-800 font-medium'
                                : 'text-muted-foreground'
                          }`}
                        >
                          <span className="truncate">
                            {item.status === 'failed'
                              ? `Not registered${item.failureReason ? ` · ${item.failureReason}` : ''}`
                              : item.status === 'pending_update'
                                ? 'Edit pending sync'
                                : item.status === 'synced'
                                  ? item.wasDuplicate
                                    ? 'Duplicate skipped'
                                    : item.loggedReconciled
                                      ? 'Logged (past · reconciled)'
                                      : item.usedOcrFallback
                                        ? 'Logged via OCR'
                                        : 'Logged'
                                  : isHeldPreReconciliation
                                    ? 'Before reconciliation · Paused'
                                    : item.importAsReconciled
                                      ? 'Pending upload (past · reconciled)'
                                      : 'Pending sync'}
                          </span>
                          {effectiveAccount && <span className="shrink-0">· {effectiveAccount}</span>}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isHeldPreReconciliation && (
                        <button
                          type="button"
                          disabled={connState !== 'connected'}
                          onClick={() => void handleUploadPreReconciliationItem(item)}
                          className="min-h-9 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium bg-amber-100/90 text-amber-900 hover:bg-amber-200/80 disabled:opacity-45 transition-colors"
                          title={
                            connState === 'connected'
                              ? 'Upload as past (reconciled) without changing current cash'
                              : 'Connect to desktop to upload'
                          }
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>Upload</span>
                        </button>
                      )}
                      {item.status === 'synced' && item.wasDuplicate && (
                        <button
                          type="button"
                          onClick={() => void handleForceLogDuplicate(item)}
                          className="min-h-9 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium bg-amber-100/90 text-amber-900 hover:bg-amber-200/80 transition-colors"
                          title="Bypass duplicate check and log this transaction on desktop"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Log anyway</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors ${
                          item.status === 'failed'
                            ? 'text-rose-700 bg-rose-100 hover:bg-rose-200/80'
                            : 'text-muted-foreground hover:text-foreground hover:bg-white/75'
                        }`}
                        title="Edit expense details"
                        aria-label="Edit capture"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {item.status === 'pending' && !isHeldPreReconciliation && !item.importAsReconciled && (
                        <button
                          type="button"
                          onClick={() => void handleShareItemToFolder(item)}
                          className="h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-white/75 transition-colors"
                          title="Save to BudgetTracker/inbox/ folder"
                          aria-label="Save capture to inbox folder"
                        >
                          <Share2 className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void deleteOutboxItem(item.id).then(() => refreshItems())}
                        className="h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-rose-700 hover:bg-rose-50 transition-colors"
                        aria-label="Delete capture"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Edit Capture Sheet / Modal */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditingItem(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_24px_48px_-12px_rgba(22,24,29,0.22)] space-y-4 max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">
                  {editingItem.status === 'failed'
                    ? 'Enter Receipt Details'
                    : editingItem.status === 'synced' || editingItem.status === 'pending_update'
                      ? 'Edit Logged Expense'
                      : 'Edit Pending Expense'}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {editingItem.status === 'failed'
                    ? 'OCR could not read a total. Enter it below to log on desktop.'
                    : editingItem.syncedTransactionId
                      ? 'Changes will update the transaction on your desktop.'
                      : 'These exact values will be logged when synced to desktop.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-card shrink-0"
                aria-label="Close editor"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editingItem.imageBase64 && (
              <div className="rounded-2xl bg-card p-2 flex justify-center">
                <img
                  src={`data:${editingItem.imageMimeType || 'image/jpeg'};base64,${editingItem.imageBase64}`}
                  alt="Receipt preview"
                  className="max-h-44 rounded-xl object-contain"
                />
              </div>
            )}

            <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3.5">
              {/* Type segmented toggle */}
              <div className="grid grid-cols-3 gap-1 rounded-full bg-card p-1 text-xs">
                {(['expense', 'revenue', 'investment'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setEditType(t)}
                    className={`min-h-9 rounded-full py-1.5 font-semibold capitalize transition-all ${
                      editType === t
                        ? 'bg-white text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t === 'revenue' ? 'Income' : t}
                  </button>
                ))}
              </div>

              {/* Amount + Currency */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2 space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Amount</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editAmount}
                    onChange={(e) => {
                      setEditAmount(e.target.value);
                      if (editError) setEditError('');
                    }}
                    placeholder="e.g. 14.50"
                    autoFocus
                    className="w-full min-h-11 rounded-2xl bg-card px-3.5 py-2 text-base tabular-nums outline-none focus:ring-2 focus:ring-ring/25"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Currency</label>
                  <select
                    value={editCurrency}
                    onChange={(e) => setEditCurrency(e.target.value as Currency)}
                    className="w-full min-h-11 rounded-2xl bg-card px-3 py-2 text-base outline-none focus:ring-2 focus:ring-ring/25"
                  >
                    {SUPPORTED_CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Description / Merchant</label>
                <input
                  type="text"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="e.g. Coop, Coffee, Pharmacy"
                  className="w-full min-h-11 rounded-2xl bg-card px-3.5 py-2 text-base outline-none focus:ring-2 focus:ring-ring/25"
                />
              </div>

              {/* Account */}
              {visibleAccounts.length > 0 && (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Account</label>
                  <select
                    value={editAccount}
                    onChange={(e) => setEditAccount(e.target.value)}
                    className="w-full min-h-11 rounded-2xl bg-card px-3 py-2 text-base outline-none focus:ring-2 focus:ring-ring/25"
                  >
                    <option value="">Automatic</option>
                    {visibleAccounts.map((acc) => (
                      <option key={acc.id} value={acc.name}>
                        {acc.name} ({acc.currency})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {editError && <p className="text-xs text-destructive">{editError}</p>}

              <div className="flex items-center gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1 min-h-11"
                  onClick={() => setEditingItem(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" className="flex-1 min-h-11">
                  {editingItem.status === 'failed' ? 'Save & Send' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <MobileSetupFilesModal
        open={setupFilesOpen}
        onClose={() => setSetupFilesOpen(false)}
        metadata={metadata}
        initialPlatform={setupFilesPlatform}
      />

      {/* Calm Safe-Area Footer */}
      <footer className="px-4 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] mt-auto">
        <div className="max-w-md mx-auto flex items-center justify-between text-xs font-medium text-muted-foreground">
          <button
            type="button"
            onClick={() => setAutomationsOpen(true)}
            className="min-h-11 inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
          >
            <Download className="h-4 w-4" />
            <span>Download automations</span>
          </button>

          <button
            type="button"
            onClick={handleUnpair}
            className="min-h-11 inline-flex items-center gap-1.5 hover:text-destructive transition-colors"
          >
            <Unlink className="h-4 w-4" />
            <span>Unpair</span>
          </button>
        </div>
      </footer>
      <Toaster position="top-center" richColors />
    </div>
  );
}
