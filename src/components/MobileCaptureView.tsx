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
  Monitor,
  Unlink,
  Receipt,
  Wallet,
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
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  listOutboxItems,
  enqueueOutboxItem,
  markOutboxItemSynced,
  deleteOutboxItem,
  clearSyncedOutboxItems,
  compressReceiptImage,
  blobToBase64,
  consumeStagedSharePayloads,
  buildInboxFileFromOutboxItem,
  type PhoneCaptureItem,
} from '@/lib/mobileOutbox';
import {
  getCachedMobileMetadata,
  clearMobilePairing,
  setMobileCompanionMode,
  type PairingConfig,
  type DesktopSyncMetadata,
} from '@/lib/pairingStorage';
import { formatCurrency } from '@/lib/currency-service';
import { parseEmlContent } from '@/lib/receiptImport';
import type { SyncConnectionState, MobilePeerClient } from '@/lib/phoneSync';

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
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Hybrid voice recording state
  const [voiceMode, setVoiceMode] = useState<'idle' | 'speech' | 'audio'>('idle');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [recordSeconds, setRecordSeconds] = useState(0);

  const clientRef = useRef<MobilePeerClient | null>(null);
  const inFlightRef = useRef<Set<string>>(new Set());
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

  useEffect(() => {
    selectedAccountRef.current = selectedAccount;
  }, [selectedAccount]);

  useEffect(() => {
    connStateRef.current = connState;
  }, [connState]);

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

  const flushPending = useCallback(async () => {
    const client = clientRef.current;
    if (!client) return;
    const all = await listOutboxItems();
    const pending = all.filter(i => i.status === 'pending' && !inFlightRef.current.has(i.id));
    for (const item of pending) {
      const sent = client.sendCapture(item);
      if (sent) {
        inFlightRef.current.add(item.id);
      } else {
        break;
      }
    }
  }, []);

  // Load outbox immediately, then defer WebRTC P2P client until after first paint
  useEffect(() => {
    let active = true;
    const inFlight = inFlightRef.current;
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
              inFlight.clear();
            }
          },
          onMetadata: (meta) => {
            if (!active) return;
            setMetadata(meta);
            setNowTick(Date.now());
          },
          onAck: (id, summary) => {
            inFlight.delete(id);
            void markOutboxItemSynced(id, summary).then(() => {
              if (active) void refreshItems();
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
      inFlight.clear();
      clientRef.current?.destroy();
      clientRef.current = null;
    };
  }, [pairing, refreshItems, flushPending]);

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
        toast.success(`Saved offline (${item.previewSummary || 'Shared receipt'}) — will sync when desktop opens`);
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
        if (p.images && p.images.length > 0) {
          for (const img of p.images) {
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
        } else if (textParts) {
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
      toast.success('Saved offline — will sync when desktop opens');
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
          toast.success(`${label} saved offline — will sync when desktop opens`);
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
          toast.success('PDF saved offline — will sync when desktop opens');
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
          toast.success('Email receipt saved offline — will sync when desktop opens');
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
              toast.success('Voice note saved offline — will sync when desktop opens');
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

  const handleOpenFullApp = () => {
    setMobileCompanionMode(false);
    clearPairingHashFromUrl();
    onExitCompanionMode();
  };

  const pendingCount = items.filter(i => i.status === 'pending').length;
  const syncedCount = items.filter(i => i.status === 'synced').length;

  const visibleAccounts = useMemo(() => {
    const all = metadata?.accounts ?? [];
    return all.filter(a => !a.excludeFromProjection);
  }, [metadata]);

  const baseCurrency = metadata?.baseCurrency ?? 'CHF';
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

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col">
      {/* Minimal Sticky Header */}
      <header className="sticky top-0 z-20 border-b border-border/60 bg-background/85 backdrop-blur-md px-4 py-3">
        <div className="max-w-md mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-foreground text-background flex items-center justify-center shrink-0">
              <Wallet className="h-3.5 w-3.5" />
            </div>
            <span className="text-sm font-semibold tracking-tight truncate">Quick Capture</span>
          </div>

          <button
            type="button"
            onClick={() => clientRef.current?.reconnectNow()}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border transition-colors ${
              connState === 'connected'
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
                : connState === 'connecting'
                  ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25'
                  : 'bg-muted/70 text-muted-foreground border-border'
            }`}
            title="Tap to reconnect"
          >
            {connState === 'connected' ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span>Live</span>
              </>
            ) : connState === 'connecting' ? (
              <>
                <RefreshCw className="h-3 w-3 animate-spin" />
                <span>Connecting</span>
              </>
            ) : (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
                <span>Offline</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4 pb-6 max-w-md w-full mx-auto space-y-4">
        {/* Remaining Balance Card (Visible Accounts) */}
        <section className="rounded-2xl border border-border/80 bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Remaining balance
              </span>
              {syncFreshnessLabel && (
                <>
                  <span className="text-muted-foreground/40 text-[11px]">·</span>
                  <span className="text-[11px] text-muted-foreground truncate">{syncFreshnessLabel}</span>
                </>
              )}
            </div>

            {hasBalanceData && (
              <button
                type="button"
                onClick={() => setBalancesVisible(v => !v)}
                className="h-7 w-7 -mr-1 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors"
                aria-label={balancesVisible ? 'Hide balances' : 'Reveal balances'}
                title={balancesVisible ? 'Hide balances' : 'Reveal balances'}
              >
                {balancesVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>

          <div className="mt-1.5">
            {hasBalanceData ? (
              <button
                type="button"
                onClick={() => setBalancesVisible(v => !v)}
                className="group text-left focus:outline-none"
                title={balancesVisible ? 'Tap to mask' : 'Tap to reveal'}
              >
                {balancesVisible ? (
                  <p
                    className={`text-[28px] leading-tight font-semibold tracking-tight tabular-nums ${
                      visibleTotalInBase < 0 ? 'text-destructive' : 'text-foreground'
                    }`}
                  >
                    {formatCurrency(visibleTotalInBase, baseCurrency)}
                  </p>
                ) : (
                  <p className="text-[28px] leading-tight font-semibold tracking-tight tabular-nums flex items-baseline gap-2">
                    <span className="tracking-widest text-foreground/80">•••••</span>
                    <span className="text-sm font-medium text-muted-foreground">{baseCurrency}</span>
                  </p>
                )}
              </button>
            ) : (
              <p className="text-sm text-muted-foreground py-1">
                {connState === 'connected' ? 'Syncing balances…' : 'Open desktop to sync balances'}
              </p>
            )}
          </div>

          {/* Visible Account Pills (Balance + 1-Tap Target Account Selector) */}
          {visibleAccounts.length > 0 && (
            <div className="mt-3.5 pt-3 border-t border-border/50 flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {visibleAccounts.map((acc) => {
                const active = selectedAccount === acc.name;
                const hasNativeBalance = typeof acc.balance === 'number';
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setSelectedAccount(active ? '' : acc.name)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition-all border ${
                      active
                        ? 'bg-foreground text-background border-foreground shadow-xs'
                        : 'bg-muted/55 text-foreground border-border/60 hover:bg-muted'
                    }`}
                    title={active ? 'Tap to use automatic account matching' : `Tag next capture to ${acc.name}`}
                  >
                    <span className="font-medium">{acc.name}</span>
                    {hasNativeBalance && (
                      <span
                        className={`text-[11px] tabular-nums ${
                          active ? 'text-background/75' : 'text-muted-foreground'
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
            className="min-h-[118px] rounded-2xl bg-foreground text-background hover:bg-foreground/92 active:scale-[0.985] disabled:opacity-60 transition-all p-4 flex flex-col items-start justify-between text-left shadow-sm"
          >
            <div className="h-10 w-10 rounded-xl bg-background/14 flex items-center justify-center">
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
              <div className="text-xs opacity-70 mt-0.5">Camera</div>
            </div>
          </button>

          <button
            type="button"
            disabled={processingMedia}
            onClick={() => void handlePasteFromClipboard()}
            className="min-h-[118px] rounded-2xl border border-border bg-card hover:bg-muted/50 active:scale-[0.985] disabled:opacity-60 transition-all p-4 flex flex-col items-start justify-between text-left shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          >
            <div className="h-10 w-10 rounded-xl bg-muted flex items-center justify-center text-foreground">
              <ClipboardPaste className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[15px] font-semibold leading-tight text-foreground">Paste</div>
              <div className="text-xs text-muted-foreground mt-0.5">Image or text</div>
            </div>
          </button>
        </section>

        {/* Smaller Composer Below: Type, Voice Record & Attachments */}
        <form onSubmit={(e) => void handleSubmitText(e)} className="space-y-2">
          <div className="rounded-2xl border border-border/90 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.02)] focus-within:border-foreground/35 transition-colors overflow-hidden">
            {/* Active account tag indicator (only when a specific account pill is selected) */}
            {selectedAccount && (
              <div className="px-3 pt-2 pb-0.5 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>
                  Logging to <strong className="font-medium text-foreground">{selectedAccount}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedAccount('')}
                  className="inline-flex items-center gap-0.5 hover:text-foreground transition-colors"
                >
                  <span>Auto</span>
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {/* Live Recording Strip */}
            {voiceMode !== 'idle' && (
              <div className="px-3 py-1.5 bg-destructive/8 border-b border-destructive/15 flex items-center justify-between text-xs text-destructive">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2 w-2 rounded-full bg-destructive animate-pulse shrink-0" />
                  <span className="font-medium truncate">
                    {voiceMode === 'speech' ? 'Listening…' : `Recording ${formatDuration(recordSeconds)}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={stopVoiceCapture}
                  className="text-[11px] font-semibold uppercase tracking-wide hover:underline shrink-0"
                >
                  Stop
                </button>
              </div>
            )}

            <div className="flex items-center gap-1 px-2 py-1.5">
              {/* Attachments Popover: Gallery, PDF, EML/Text */}
              <Popover open={attachMenuOpen} onOpenChange={setAttachMenuOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    disabled={processingMedia}
                    className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors shrink-0 disabled:opacity-50"
                    aria-label="Attach photo, PDF, or email file"
                    title="Attach photo, PDF, or email file"
                  >
                    <Paperclip className="h-4 w-4" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" side="top" sideOffset={8} className="w-52 p-1.5 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      galleryInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-muted transition-colors text-left"
                  >
                    <ImageIcon className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div>
                      <div>Photo Library</div>
                      <div className="text-[10px] font-normal text-muted-foreground">Receipt or screenshot</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      pdfInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-muted transition-colors text-left"
                  >
                    <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div>
                      <div>PDF Receipt</div>
                      <div className="text-[10px] font-normal text-muted-foreground">Invoice or bill (.pdf)</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      emailFileInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-muted transition-colors text-left"
                  >
                    <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div>
                      <div>Email / Text File</div>
                      <div className="text-[10px] font-normal text-muted-foreground">.eml, .txt, or .html</div>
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
                className="flex-1 min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60 py-1.5 px-1"
                autoComplete="off"
              />

              {/* Hybrid Voice Record Button */}
              <button
                type="button"
                disabled={processingMedia}
                onClick={handleToggleVoice}
                className={`h-8 w-8 rounded-full flex items-center justify-center transition-colors shrink-0 disabled:opacity-50 ${
                  voiceMode !== 'idle'
                    ? 'bg-destructive/15 text-destructive'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/80'
                }`}
                aria-label={voiceMode !== 'idle' ? 'Stop voice recording' : 'Record voice note'}
                title={voiceMode !== 'idle' ? 'Stop voice recording' : 'Dictate or record voice note'}
              >
                {voiceMode !== 'idle' ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-4 w-4" />}
              </button>

              {/* Compact Send Button */}
              <button
                type="submit"
                disabled={!displayTextValue.trim()}
                className="h-8 w-8 rounded-full bg-foreground text-background hover:bg-foreground/90 disabled:opacity-25 flex items-center justify-center transition-all shrink-0"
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

        {/* Offline Queue Banner */}
        {pendingCount > 0 && connState !== 'connected' && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2 min-w-0">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                <strong>{pendingCount}</strong> queued offline — opens desktop to sync
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs shrink-0"
              onClick={() => clientRef.current?.reconnectNow()}
            >
              Retry
            </Button>
          </div>
        )}

        {/* Recent Captures */}
        <section className="space-y-2 pt-1">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Recent {items.length > 0 ? `(${items.length})` : ''}
            </h2>
            {syncedCount > 0 && (
              <button
                type="button"
                onClick={() => void clearSyncedOutboxItems().then(() => refreshItems())}
                className="text-[11px] text-muted-foreground hover:text-foreground transition-colors"
              >
                Clear synced
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <p className="text-xs text-muted-foreground/80 px-0.5 py-2">
              No recent captures yet. Snap a receipt, paste a screenshot, or type/dictate an expense above.
            </p>
          ) : (
            <div className="rounded-2xl border border-border/80 bg-card divide-y divide-border/60 overflow-hidden">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="px-3 py-2.5 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.status === 'synced' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate flex items-center gap-1.5">
                        {renderItemIcon(item)}
                        <span className="truncate">{item.previewSummary || item.text || 'Receipt capture'}</span>
                      </p>
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                        <span>{item.status === 'synced' ? 'Synced' : 'Pending sync'}</span>
                        {item.accountHint && <span>· {item.accountHint}</span>}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {item.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void handleShareItemToFolder(item)}
                        className="p-1.5 text-muted-foreground hover:text-foreground rounded-md transition-colors"
                        title="Save to BudgetTracker/inbox/ folder"
                        aria-label="Save capture to inbox folder"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void deleteOutboxItem(item.id).then(() => refreshItems())}
                      className="p-1.5 text-muted-foreground hover:text-destructive rounded-md transition-colors"
                      aria-label="Delete capture"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Subtle Footer */}
      <footer className="border-t border-border/60 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] mt-auto">
        <div className="max-w-md mx-auto flex items-center justify-between text-xs text-muted-foreground">
          <button
            type="button"
            onClick={handleOpenFullApp}
            className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
          >
            <Monitor className="h-3.5 w-3.5" />
            <span>Open Full App</span>
          </button>

          <button
            type="button"
            onClick={handleUnpair}
            className="inline-flex items-center gap-1.5 hover:text-destructive transition-colors"
          >
            <Unlink className="h-3.5 w-3.5" />
            <span>Unpair</span>
          </button>
        </div>
      </footer>
      <Toaster position="top-center" richColors />
    </div>
  );
}
