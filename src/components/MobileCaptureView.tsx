import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { FluxKnotRibbon } from '@/components/mobile/FluxKnotRibbon';
import {
  MobileDocumentPreview,
  type DocumentPreviewPayload,
} from '@/components/mobile/MobileDocumentPreview';
import { MobileOnboardingView } from '@/components/mobile/MobileOnboardingView';
import { MobileSettingsSheet } from '@/components/mobile/MobileSettingsSheet';
import { formatRelativeEpoch } from '@/components/mobile/mobilePlatform';
import { formatCurrency } from '@/lib/currency-service';
import {
  blobToBase64,
  clearSyncedOutboxItems,
  compressReceiptImage,
  consumeStagedSharePayloads,
  deleteOutboxItem,
  enqueueOutboxItem,
  listOutboxItems,
  updateOutboxItem,
  type PhoneCaptureItem,
} from '@/lib/mobileOutbox';
import {
  completePendingOAuthRedirect,
  computeAtmosphere,
  connectMobileGoogleDrive,
  disconnectMobileDrive,
  getVisibleAccounts,
  hydrateMobileStateFromIdb,
  isDriveConnected,
  loadCachedVaultMeta,
  loadCompanionPrefs,
  syncMobileDriveNow,
  updateCompanionPrefs,
  type AtmosphereTheme,
  type MobileCompanionPrefs,
  type SyncedVaultMeta,
} from '@/lib/mobileDriveSync';
import type { PairingConfig } from '@/lib/pairingStorage';
import type { PairingQrPayload } from '@/lib/pairingQr';
import type { Currency } from '@/lib/types';

export interface MobileCaptureViewProps {
  /** Legacy prop kept optional for backwards compatibility with App.tsx */
  pairing?: PairingConfig | null;
  initialSharedText?: string | null;
  onConsumeSharedText?: () => void;
  incomingPairing?: PairingQrPayload | null;
  onConsumeIncomingPairing?: () => void;
  onExitCompanionMode?: () => void;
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

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const ATMOSPHERE_STYLES: Record<
  AtmosphereTheme,
  { container: string; labelInk: string }
> = {
  ocean: { container: 'bg-[#E8F4FD]', labelInk: 'text-[#0C4A6E]' },
  surplus: { container: 'bg-[#E7F8F0]', labelInk: 'text-[#064E3B]' },
  triage: { container: 'bg-[#FEF5E4]', labelInk: 'text-[#78350F]' },
  alert: { container: 'bg-[#FFEBEF]', labelInk: 'text-[#881337]' },
};

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB safety cap matching COMPANION_APP_SPEC.md

export function MobileCaptureView({
  initialSharedText,
  onConsumeSharedText,
  incomingPairing,
  onConsumeIncomingPairing,
}: MobileCaptureViewProps) {
  const [hydrated, setHydrated] = useState(false);
  const [prefs, setPrefs] = useState<MobileCompanionPrefs>(() => loadCompanionPrefs());
  const [connected, setConnected] = useState<boolean>(() => isDriveConnected());
  const [meta, setMeta] = useState<SyncedVaultMeta | null>(() => loadCachedVaultMeta());
  const [outbox, setOutbox] = useState<PhoneCaptureItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [onboardingStep, setOnboardingStep] = useState<1 | 2>(1);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);

  const [balancesVisible, setBalancesVisible] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<string | null>(null);
  const [composerText, setComposerText] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [activePreview, setActivePreview] = useState<DocumentPreviewPayload | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Voice capture state (SpeechRecognition primary, MediaRecorder audio fallback)
  const [voiceMode, setVoiceMode] = useState<'idle' | 'speech' | 'audio'>('idle');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const reloadLocalState = useCallback(async () => {
    setPrefs(loadCompanionPrefs());
    setConnected(isDriveConnected());
    setMeta(loadCachedVaultMeta());
    const items = await listOutboxItems();
    setOutbox(items);
  }, []);

  const triggerSync = useCallback(
    async (allowInteractiveReconnect = false) => {
      if (!isDriveConnected()) return;
      setIsSyncing(true);
      setLastError(null);
      try {
        const res = await syncMobileDriveNow({ allowInteractiveReconnect });
        if (res.meta) setMeta(res.meta);
        if (res.error) setLastError(res.error);
        await reloadLocalState();
      } finally {
        setIsSyncing(false);
      }
    },
    [reloadLocalState],
  );

  // Initial hydration + OAuth redirect callback completion
  useEffect(() => {
    let active = true;
    void (async () => {
      await hydrateMobileStateFromIdb();
      const oauthRes = await completePendingOAuthRedirect();
      if (!active) return;

      const latestPrefs = loadCompanionPrefs();
      const nowConnected = isDriveConnected();
      setPrefs(latestPrefs);
      setConnected(nowConnected);
      setMeta(loadCachedVaultMeta());
      const items = await listOutboxItems();
      if (!active) return;
      setOutbox(items);

      if (oauthRes.handled) {
        if (oauthRes.error) {
          setLastError(oauthRes.error);
          setOnboardingError(oauthRes.error);
        } else if (oauthRes.paired) {
          if (!latestPrefs.hasCompletedOnboarding) {
            setOnboardingStep(2);
          } else {
            toast.success('Connected to Google Drive');
          }
        }
      }

      setHydrated(true);
      if (nowConnected) {
        void triggerSync(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [triggerSync]);

  // Sync automatically on visibility return and network reconnect + keep relative timestamps fresh
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && isDriveConnected()) {
        setNowMs(Date.now());
        void triggerSync(false);
      }
    };
    const onOnline = () => {
      if (isDriveConnected()) {
        void triggerSync(false);
      }
    };
    const tick = window.setInterval(() => setNowMs(Date.now()), 30_000);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [triggerSync]);

  // Consume Android Service Worker POST Web Share Target payloads into split-screen DocumentPreview
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    void (async () => {
      const staged = await consumeStagedSharePayloads();
      if (cancelled || staged.length === 0) return;
      const latest = staged[0];
      if (latest.images && latest.images.length > 0) {
        const img = latest.images[0];
        const blob = new Blob([img.bytes], { type: img.type || 'image/jpeg' });
        try {
          const compressed = await compressReceiptImage(blob, 1280, 0.78);
          const previewUrl = `data:${compressed.mimeType};base64,${compressed.base64}`;
          setActivePreview({
            kind: 'image',
            displayName: img.name || 'Shared Receipt',
            previewUrl,
            base64: compressed.base64,
            mimeType: compressed.mimeType,
          });
        } catch {
          toast.error('Could not decode shared image.');
        }
        return;
      }
      if (latest.files && latest.files.length > 0) {
        const doc = latest.files[0];
        const blob = new Blob([doc.bytes], { type: doc.type || 'application/octet-stream' });
        if (blob.size > MAX_FILE_BYTES) {
          toast.error('Shared file is larger than 10 MB.');
          return;
        }
        const base64 = await blobToBase64(blob);
        const previewUrl = URL.createObjectURL(blob);
        setActivePreview({
          kind: 'file',
          displayName: doc.name || 'Shared Document',
          previewUrl,
          base64,
          mimeType: doc.type || 'application/pdf',
        });
        return;
      }
      const combined = [latest.title, latest.text, latest.url].filter(Boolean).join('\n').trim();
      if (combined) {
        setActivePreview({
          kind: 'text',
          displayName: latest.title || 'Shared Note',
          content: combined,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated]);

  // Consume URL-shared text if present
  useEffect(() => {
    if (!initialSharedText) return;
    setActivePreview({
      kind: 'text',
      displayName: 'Shared Text',
      content: initialSharedText,
    });
    onConsumeSharedText?.();
  }, [initialSharedText, onConsumeSharedText]);

  // Voice recording duration timer
  useEffect(() => {
    if (voiceMode === 'idle') {
      setRecordSeconds(0);
      return;
    }
    const id = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [voiceMode]);

  // Revoke object URLs when closing preview
  const closePreview = useCallback(() => {
    setActivePreview((prev) => {
      if (prev && prev.kind === 'file' && prev.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
  }, []);

  const enqueueAndSync = useCallback(
    async (
      input: Omit<PhoneCaptureItem, 'id' | 'createdAt' | 'status'>,
    ) => {
      await enqueueOutboxItem(input);
      await reloadLocalState();
      if (isDriveConnected()) {
        void triggerSync(false);
      }
    },
    [reloadLocalState, triggerSync],
  );

  // Voice capture controls
  const stopVoice = useCallback(() => {
    if (speechRef.current) {
      try {
        speechRef.current.stop();
      } catch {
        // ignore
      }
      speechRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setVoiceMode('idle');
  }, []);

  const toggleVoice = useCallback(async () => {
    if (voiceMode !== 'idle') {
      stopVoice();
      return;
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = navigator.language || 'en-US';
        rec.continuous = true;
        rec.interimResults = true;
        const baseText = composerText.trim();
        rec.onresult = (event) => {
          let transcript = '';
          for (let i = 0; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
          }
          const combined = [baseText, transcript.trim()].filter(Boolean).join(' ');
          setComposerText(combined);
        };
        rec.onerror = () => {
          speechRef.current = null;
          setVoiceMode('idle');
        };
        rec.onend = () => {
          speechRef.current = null;
          setVoiceMode('idle');
        };
        speechRef.current = rec;
        setVoiceMode('speech');
        rec.start();
        return;
      } catch {
        // fall through to audio recording
      }
    }

    // Fallback: record audio memo and upload as `kind: 'audio'`
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Voice capture is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const preferredMime = MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        if (chunks.length === 0) return;
        const mime = recorder.mimeType || 'audio/mp4';
        const blob = new Blob(chunks, { type: mime });
        const ext = mime.includes('mp4') ? 'm4a' : 'webm';
        const fileName = `voice_${Date.now()}.${ext}`;
        void blobToBase64(blob).then((base64) =>
          enqueueAndSync({
            kind: 'audio',
            accountHint: selectedAccount ?? undefined,
            fileBase64: base64,
            fileMimeType: mime,
            fileName,
            previewSummary: `Voice memo (${fileName})`,
          }),
        );
      };
      mediaRecorderRef.current = recorder;
      setVoiceMode('audio');
      recorder.start();
    } catch {
      toast.error('Microphone permission was denied.');
      setVoiceMode('idle');
    }
  }, [voiceMode, stopVoice, composerText, selectedAccount, enqueueAndSync]);

  // Text capture submission
  const handleSubmitText = useCallback(() => {
    if (voiceMode !== 'idle') stopVoice();
    const raw = composerText.trim();
    if (!raw) return;
    setComposerText('');
    void enqueueAndSync({
      kind: 'text',
      text: raw,
      accountHint: selectedAccount ?? undefined,
      previewSummary: raw,
    });
  }, [voiceMode, stopVoice, composerText, selectedAccount, enqueueAndSync]);

  // File / Camera selection → DocumentPreview
  const handleFilePicked = useCallback(async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error('File is larger than 10 MB.');
      return;
    }

    const lowerName = file.name.toLowerCase();
    const mime = (file.type || '').toLowerCase();
    const isImage =
      mime.startsWith('image/') ||
      /\.(?:jpe?g|png|webp|heic|heif|gif)$/i.test(lowerName);
    const isPdf = mime === 'application/pdf' || lowerName.endsWith('.pdf');

    try {
      if (isImage) {
        const compressed = await compressReceiptImage(file, 1280, 0.78);
        setActivePreview({
          kind: 'image',
          displayName: file.name || 'Receipt Photo',
          previewUrl: `data:${compressed.mimeType};base64,${compressed.base64}`,
          base64: compressed.base64,
          mimeType: compressed.mimeType,
        });
      } else if (isPdf) {
        const base64 = await blobToBase64(file);
        const previewUrl = URL.createObjectURL(file);
        setActivePreview({
          kind: 'file',
          displayName: file.name || 'Document.pdf',
          previewUrl,
          base64,
          mimeType: 'application/pdf',
        });
      } else {
        const text = await file.text();
        setActivePreview({
          kind: 'text',
          displayName: file.name || 'Note',
          content: text.trim() || '(Empty file)',
        });
      }
    } catch {
      toast.error('Could not open that file. Please try another.');
    }
  }, []);

  const handleSendPreview = useCallback(
    (note: string | undefined, accountHint: string | undefined) => {
      if (!activePreview) return;
      if (activePreview.kind === 'image') {
        void enqueueAndSync({
          kind: 'image',
          text: note,
          imageBase64: activePreview.base64,
          imageMimeType: activePreview.mimeType,
          accountHint,
          previewSummary: note || activePreview.displayName,
        });
      } else if (activePreview.kind === 'file') {
        void enqueueAndSync({
          kind: 'file',
          text: note,
          fileBase64: activePreview.base64,
          fileMimeType: activePreview.mimeType,
          fileName: activePreview.displayName,
          accountHint,
          previewSummary: note || activePreview.displayName,
        });
      } else {
        const effectiveText = note || activePreview.content;
        void enqueueAndSync({
          kind: 'text',
          text: effectiveText,
          accountHint,
          previewSummary: effectiveText.slice(0, 80),
        });
      }
      closePreview();
    },
    [activePreview, enqueueAndSync, closePreview],
  );

  // Derived UI state matching HomeView.swift
  const visibleAccounts = useMemo(() => getVisibleAccounts(meta), [meta]);
  const pendingCount = useMemo(
    () => outbox.filter((i) => i.status === 'pending' || i.status === 'failed').length,
    [outbox],
  );
  const hasFailed = useMemo(() => outbox.some((i) => i.status === 'failed'), [outbox]);
  const hasSynced = useMemo(() => outbox.some((i) => i.status === 'synced'), [outbox]);
  const atmosphere = useMemo(
    () => computeAtmosphere({ connected, meta, pendingCount, hasFailed }),
    [connected, meta, pendingCount, hasFailed],
  );
  const atmosphereStyle = ATMOSPHERE_STYLES[atmosphere];

  const pairedDesktopLabel =
    prefs.pairedDesktopName?.trim() || meta?.desktopLabel?.trim() || 'your computer';

  const freshnessSubtitle = useMemo(() => {
    if (!connected) return 'Pair your computer in Settings';
    if (!meta) return 'Open Budget Tracker on your computer to finish syncing';
    return formatRelativeEpoch(prefs.lastSyncEpoch, nowMs);
  }, [connected, meta, prefs.lastSyncEpoch, nowMs]);

  const balanceDisplayText = useMemo(() => {
    if (!meta || typeof meta.visibleTotalInBase !== 'number') return '•••••';
    if (!balancesVisible) return `••••• ${meta.baseCurrency}`;
    return formatCurrency(meta.visibleTotalInBase, meta.baseCurrency as Currency);
  }, [meta, balancesVisible]);

  const syncBadge = useMemo(() => {
    if (isSyncing) {
      return { label: 'Syncing…', cls: 'bg-[#E8F4FD] text-[#0C4A6E]' };
    }
    if (!connected) {
      return { label: 'Not paired', cls: 'bg-[#FEF5E4] text-[#78350F]' };
    }
    if (pendingCount > 0) {
      return { label: `${pendingCount} waiting`, cls: 'bg-[#E8F4FD] text-[#0C4A6E]' };
    }
    return { label: 'Synced', cls: 'bg-[#E7F8F0] text-[#064E3B]' };
  }, [isSyncing, connected, pendingCount]);

  // First-run calm 2-step onboarding matching OnboardingView.swift
  if (hydrated && !prefs.hasCompletedOnboarding) {
    return (
      <>
        <Toaster position="top-center" />
        <MobileOnboardingView
          initialStep={onboardingStep}
          pairedDesktopLabel={pairedDesktopLabel}
          initialError={onboardingError}
          incomingPairing={incomingPairing}
          onConsumeIncomingPairing={onConsumeIncomingPairing}
          onPairedInPlace={async () => {
            await reloadLocalState();
            await triggerSync(false);
          }}
          onFinish={() => {
            updateCompanionPrefs({ hasCompletedOnboarding: true });
            onConsumeIncomingPairing?.();
            void reloadLocalState();
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-[#FCFCFA] text-[#16181D] pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] touch-manipulation">
      <Toaster position="top-center" />

      {/* Hidden camera & file pickers */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFilePicked(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,image/*,.eml,.txt,text/plain,message/rfc822"
        className="hidden"
        onChange={(e) => {
          void handleFilePicked(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <main className="max-w-md mx-auto px-4 space-y-3.5">
        {/* 1. Minimal Header */}
        <header className="flex items-center gap-2 pt-1">
          <h1 className="text-[21px] font-bold tracking-[-0.02em] text-[#16181D]">
            Quick Capture
          </h1>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => {
              if (!connected) {
                setShowSettings(true);
              } else {
                void triggerSync(true);
              }
            }}
            className={`min-h-8 rounded-full px-3 py-1 text-[12px] font-semibold tabular-nums transition-transform active:scale-[0.97] ${syncBadge.cls}`}
          >
            {syncBadge.label}
          </button>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="min-h-9 rounded-full bg-[#F4F3EF] hover:bg-[#ECEAE4] px-3.5 py-1.5 text-[13px] font-semibold text-[#16181D] transition-colors active:scale-[0.97]"
          >
            Settings
          </button>
        </header>

        {/* Incoming QR Pairing Banner (when already onboarded and user scanned a new desktop QR) */}
        {incomingPairing && (
          <section className="rounded-[24px] bg-[#E8F4FD] p-4 flex items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <p className="text-[14px] font-bold text-[#0C4A6E]">
                Pair with {incomingPairing.desktopLabel}?
              </p>
              <p className="text-[12.5px] text-[#474C57]">
                Sign in with Google Drive to link this phone.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onConsumeIncomingPairing?.()}
                className="min-h-9 rounded-full bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#474C57]"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await connectMobileGoogleDrive(incomingPairing);
                  if (res.status === 'redirecting') return;
                  if (res.error) {
                    setLastError(res.error);
                  } else {
                    onConsumeIncomingPairing?.();
                    await reloadLocalState();
                    await triggerSync(false);
                    toast.success(`Paired with ${incomingPairing.desktopLabel}`);
                  }
                }}
                className="min-h-9 rounded-full bg-[#16181D] px-3.5 py-1.5 text-[12.5px] font-semibold text-white"
              >
                Connect
              </button>
            </div>
          </section>
        )}

        {/* 2. Adaptive Atmosphere Balance Hero Card + Flux Knot Ribbon */}
        <section
          className={`relative rounded-[28px] overflow-hidden px-5 py-[18px] transition-colors duration-300 ${atmosphereStyle.container}`}
        >
          <FluxKnotRibbon
            atmosphere={atmosphere}
            className="absolute top-1.5 right-1.5 w-[184px] h-[86px]"
          />

          <div className="relative z-10">
            {!connected ? (
              <div className="space-y-2.5">
                <h2 className="text-[19px] font-bold tracking-tight text-[#16181D]">
                  Not paired yet
                </h2>
                <p className="text-[13.5px] leading-relaxed text-[#474C57] max-w-[270px]">
                  Pair with your computer to see your balance and send expenses automatically.
                </p>
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowSettings(true)}
                    className="min-h-10 rounded-full bg-[#16181D] hover:bg-[#16181D]/90 px-4 py-2 text-[13.5px] font-semibold text-white transition-transform active:scale-[0.98]"
                  >
                    Pair computer
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className={`text-[12.5px] font-semibold ${atmosphereStyle.labelInk}`}>
                      Remaining balance
                    </p>
                    <p className="text-[12px] tabular-nums text-[#474C57]">
                      {freshnessSubtitle}
                    </p>
                  </div>
                  {meta && (
                    <button
                      type="button"
                      onClick={() => setBalancesVisible((v) => !v)}
                      className="min-h-8 rounded-full bg-white hover:bg-white/90 px-3 py-1 text-[12.5px] font-semibold text-[#16181D] transition-colors"
                    >
                      {balancesVisible ? 'Hide' : 'Show'}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setBalancesVisible((v) => !v)}
                  className="block text-left pt-2.5 pb-3.5 focus:outline-none"
                >
                  <span
                    className={`text-[32px] leading-none font-bold tracking-[-0.025em] tabular-nums ${
                      balancesVisible && (meta?.visibleTotalInBase ?? 0) < 0
                        ? 'text-[#881337]'
                        : 'text-[#16181D]'
                    }`}
                  >
                    {balanceDisplayText}
                  </span>
                </button>

                {visibleAccounts.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-0.5 -mx-1 px-1 no-scrollbar">
                    {visibleAccounts.map((acc) => {
                      const active = selectedAccount === acc.name;
                      const amountStr =
                        typeof acc.balance === 'number'
                          ? balancesVisible
                            ? ` · ${formatCurrency(acc.balance, acc.currency as Currency)}`
                            : ' · •••'
                          : '';
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => setSelectedAccount(active ? null : acc.name)}
                          className={`shrink-0 min-h-9 rounded-full px-3.5 py-2 text-[12.5px] font-semibold tabular-nums transition-colors ${
                            active
                              ? 'bg-[#16181D] text-white'
                              : 'bg-white text-[#16181D] hover:bg-white/90'
                          }`}
                        >
                          {acc.name}
                          {amountStr}
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* 3. Two Hero Capture Action Tiles */}
        <section className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="h-[102px] rounded-[24px] bg-[#16181D] hover:bg-[#16181D]/92 px-[18px] py-3.5 flex flex-col justify-end items-start text-left transition-transform active:scale-[0.98]"
          >
            <span className="text-[16px] font-bold tracking-tight text-white">
              Snap receipt
            </span>
            <span className="text-[12.5px] text-white/75">Camera or photo</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-[102px] rounded-[24px] bg-[#F4F3EF] hover:bg-[#ECEAE4] px-[18px] py-3.5 flex flex-col justify-end items-start text-left transition-colors active:scale-[0.98]"
          >
            <span className="text-[16px] font-bold tracking-tight text-[#16181D]">
              Open file
            </span>
            <span className="text-[12.5px] text-[#474C57]">PDF, photo, email</span>
          </button>
        </section>

        {/* 4. Warm-Stone Text & Voice Composer */}
        <section className="rounded-[24px] bg-[#F4F3EF] px-3 py-2.5 space-y-2">
          {selectedAccount && (
            <div className="flex items-center justify-between px-1.5">
              <span className="text-[12px] text-[#474C57]">
                Adding to {selectedAccount}
              </span>
              <button
                type="button"
                onClick={() => setSelectedAccount(null)}
                className="text-[12px] font-semibold text-[#0C4A6E]"
              >
                Change
              </button>
            </div>
          )}

          {voiceMode !== 'idle' && (
            <div className="flex items-center justify-between rounded-[14px] bg-[#FFEBEF] px-3 py-1.5">
              <span className="text-[12.5px] font-semibold tabular-nums text-[#881337]">
                {voiceMode === 'speech'
                  ? `Listening… ${formatDuration(recordSeconds)}`
                  : `Recording… ${formatDuration(recordSeconds)}`}
              </span>
              <button
                type="button"
                onClick={stopVoice}
                className="text-[12.5px] font-semibold text-[#881337]"
              >
                Stop
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitText();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              placeholder={`12.50 coffee, 45 ${meta?.baseCurrency || 'CHF'} coop…`}
              className="flex-1 min-w-0 min-h-10 bg-transparent pl-1.5 text-[15.5px] text-[#16181D] placeholder:text-[#656B78] outline-none"
            />
            <button
              type="button"
              onClick={() => void toggleVoice()}
              className={`shrink-0 min-h-10 rounded-full px-3 py-2 text-[13px] font-semibold transition-colors ${
                voiceMode !== 'idle'
                  ? 'bg-[#FFEBEF] text-[#881337]'
                  : 'bg-white text-[#16181D] hover:bg-white/90'
              }`}
            >
              {voiceMode !== 'idle' ? 'Stop' : 'Voice'}
            </button>
            <button
              type="submit"
              disabled={!composerText.trim()}
              className="shrink-0 min-h-10 rounded-full bg-[#16181D] hover:bg-[#16181D]/90 px-4 py-2 text-[13.5px] font-semibold text-white transition-transform active:scale-[0.97] disabled:opacity-45"
            >
              Log
            </button>
          </form>
        </section>

        {/* Sync error callout (only when actionable) */}
        {lastError && (
          <div className="rounded-2xl bg-[#FFEBEF] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <p className="text-[12.5px] leading-snug text-[#881337]">{lastError}</p>
            <button
              type="button"
              onClick={() => void triggerSync(true)}
              className="shrink-0 text-[12.5px] font-semibold text-[#881337] underline underline-offset-2"
            >
              Retry
            </button>
          </div>
        )}

        {/* 5. Recent Captures Outbox */}
        <section className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[15.5px] font-bold tracking-tight text-[#16181D]">
              Recent Captures
            </h2>
            {hasSynced && (
              <button
                type="button"
                onClick={async () => {
                  await clearSyncedOutboxItems();
                  await reloadLocalState();
                }}
                className="min-h-8 text-[12.5px] font-semibold text-[#474C57] hover:text-[#16181D]"
              >
                Clear synced
              </button>
            )}
          </div>

          {outbox.length === 0 ? (
            <div className="rounded-[20px] bg-[#F4F3EF] p-4 text-[13.5px] leading-relaxed text-[#656B78]">
              Nothing logged yet. Snap a receipt, share a PDF, or type an expense above.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {outbox.slice(0, 25).map((item) => {
                const pill =
                  item.status === 'synced'
                    ? { label: 'Synced', cls: 'bg-[#E7F8F0] text-[#064E3B]' }
                    : item.status === 'failed'
                      ? { label: 'Failed', cls: 'bg-[#FFEBEF] text-[#881337]' }
                      : { label: 'Waiting', cls: 'bg-[#E8F4FD] text-[#0C4A6E]' };
                const kindLabel = (item.kind === 'share' ? 'text' : item.kind).toUpperCase();
                return (
                  <li
                    key={item.id}
                    className="rounded-[20px] bg-[#F4F3EF] px-3.5 py-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[14px] font-semibold text-[#16181D] line-clamp-2">
                        {item.previewSummary || item.text || item.fileName || 'Capture'}
                      </p>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${pill.cls}`}
                      >
                        {pill.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="font-mono text-[11px] font-medium text-[#656B78]">
                        {kindLabel}
                      </span>
                      {item.accountHint && (
                        <span className="text-[#474C57]">· {item.accountHint}</span>
                      )}
                      <div className="flex-1" />
                      {item.status === 'failed' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateOutboxItem(item.id, {
                              status: 'pending',
                              failureReason: undefined,
                            });
                            await reloadLocalState();
                            void triggerSync(true);
                          }}
                          className="min-h-8 px-1.5 font-semibold text-[#0C4A6E]"
                        >
                          Retry
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteOutboxItem(item.id);
                          await reloadLocalState();
                        }}
                        className="min-h-8 px-1.5 font-semibold text-[#656B78] hover:text-[#16181D]"
                      >
                        Remove
                      </button>
                    </div>

                    {item.status === 'failed' && item.failureReason && (
                      <p className="text-[11.5px] leading-snug text-[#881337] line-clamp-2">
                        {item.failureReason}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

      {/* Split-Screen Document / Receipt Preview */}
      <MobileDocumentPreview
        payload={activePreview}
        accounts={visibleAccounts}
        initialAccount={selectedAccount}
        onCancel={closePreview}
        onSend={handleSendPreview}
      />

      {/* Settings Sheet */}
      <MobileSettingsSheet
        open={showSettings}
        connected={connected}
        isSyncing={isSyncing}
        prefs={prefs}
        pairedDesktopLabel={pairedDesktopLabel}
        lastError={lastError}
        onClose={() => setShowSettings(false)}
        onSyncNow={() => triggerSync(true)}
        onPairedInPlace={async () => {
          await reloadLocalState();
          await triggerSync(false);
        }}
        onDisconnect={() => {
          disconnectMobileDrive();
          setLastError(null);
          void reloadLocalState();
        }}
      />
    </div>
  );
}
