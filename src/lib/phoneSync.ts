/**
 * Zero-account Phone <-> Desktop P2P pairing and capture sync powered by WebRTC (PeerJS).
 *
 * Designed behind a clean `SyncTransport` interface so an optional E2EE cloud relay
 * can be swapped in later without changing any UI code.
 */
import type { Account, Currency, TransactionType } from './types';
import type { CaptureManualValues, PhoneCaptureItem } from './mobileOutbox';
import { convertCurrency } from './currency-service';
import {
  type PairingConfig,
  type DesktopSyncMetadata,
  type SyncedAccountSummary,
  saveCachedMobileMetadata,
} from './pairingStorage';

export {
  type PairingConfig,
  type DesktopSyncMetadata,
  type SyncedAccountSummary,
  getMobilePairing,
  saveMobilePairing,
  clearMobilePairing,
  isMobileCompanionMode,
  setMobileCompanionMode,
  getCachedMobileMetadata,
  saveCachedMobileMetadata,
  buildPairingUrl,
  buildCapturePairingUrl,
  parsePairingFragment,
} from './pairingStorage';

export type SyncConnectionState = 'idle' | 'listening' | 'connecting' | 'connected' | 'offline' | 'error';

export interface SyncAckPayload {
  id: string;
  status?: 'imported' | 'duplicate' | 'unparseable' | 'updated' | 'needs_reconciliation_decision';
  summary?: string;
  transactionId?: string;
  amount?: number;
  currency?: Currency;
  description?: string;
  txType?: TransactionType;
  accountName?: string;
  usedOcrFallback?: boolean;
  reconciled?: boolean;
  lastReconciliationAt?: string;
  reason?: string;
}

export interface CaptureUpdateRequest {
  id: string;
  transactionId: string;
  patch: CaptureManualValues;
}

export type SyncWireMessage =
  | { type: 'hello'; secret: string; deviceName?: string; protocolVersion?: number }
  | { type: 'welcome'; metadata: DesktopSyncMetadata }
  | { type: 'metadata'; metadata: DesktopSyncMetadata }
  | { type: 'request_metadata' }
  | { type: 'reject'; reason: string }
  | { type: 'capture'; item: PhoneCaptureItem }
  | { type: 'update_capture'; id: string; transactionId: string; patch: CaptureManualValues }
  | ({ type: 'ack' } & SyncAckPayload);

export interface SyncTransport {
  destroy(): void;
  broadcastMetadata?(metadata: DesktopSyncMetadata): void;
}

const DESKTOP_PAIRING_KEY = 'budgetTracker_desktopPairing';
const DESKTOP_PAIRED_PAIR_ID_KEY = 'budgetTracker_desktopPairedPairId';
const COMPANION_BASE_URL_KEY = 'budgetTracker_companionBaseUrl';
const PROCESSED_CAPTURES_KEY = 'budgetTracker_processedPhoneCaptures';

const ENV_PUBLIC_APP_URL: string =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_APP_URL) || '';

function randomToken(bytes = 12): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(bytes);
    crypto.getRandomValues(arr);
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export function getDesktopPeerId(pairId: string): string {
  return `bt-host-${pairId}`;
}

export function getOrCreateDesktopPairing(): PairingConfig {
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(DESKTOP_PAIRING_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PairingConfig>;
        if (parsed.pairId && parsed.secret) {
          return { pairId: parsed.pairId, secret: parsed.secret };
        }
      }
    } catch {
      // fall through and regenerate
    }
  }
  return regenerateDesktopPairing();
}

export function regenerateDesktopPairing(): PairingConfig {
  const next: PairingConfig = {
    pairId: randomToken(8),
    secret: randomToken(16),
  };
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(DESKTOP_PAIRING_KEY, JSON.stringify(next));
    localStorage.removeItem(DESKTOP_PAIRED_PAIR_ID_KEY);
  }
  return next;
}

export function hasDesktopPairedPhone(pairId: string): boolean {
  if (typeof localStorage === 'undefined' || !pairId) return false;
  try {
    return localStorage.getItem(DESKTOP_PAIRED_PAIR_ID_KEY) === pairId;
  } catch {
    return false;
  }
}

export function markDesktopPhonePaired(pairId: string): void {
  if (typeof localStorage === 'undefined' || !pairId) return;
  try {
    localStorage.setItem(DESKTOP_PAIRED_PAIR_ID_KEY, pairId);
  } catch {
    // ignore
  }
}

export function isLocalhostOrigin(urlOrHost?: string): boolean {
  const target =
    urlOrHost ??
    (typeof window !== 'undefined' ? window.location.hostname : '');
  return (
    target === 'localhost' ||
    target === '127.0.0.1' ||
    target === '[::1]' ||
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(target)
  );
}

export function getCompanionBaseUrl(): string {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(COMPANION_BASE_URL_KEY)?.trim();
    if (saved) return saved.replace(/#.*$/, '').replace(/\?.*$/, '');
  }
  if (ENV_PUBLIC_APP_URL.trim()) {
    return ENV_PUBLIC_APP_URL.trim().replace(/#.*$/, '').replace(/\?.*$/, '');
  }
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${window.location.pathname}`;
  }
  return '';
}

export function setCompanionBaseUrl(url: string): void {
  if (typeof localStorage === 'undefined') return;
  const trimmed = url.trim().replace(/#.*$/, '').replace(/\?.*$/, '');
  if (trimmed) {
    localStorage.setItem(COMPANION_BASE_URL_KEY, trimmed);
  } else {
    localStorage.removeItem(COMPANION_BASE_URL_KEY);
  }
}

/**
 * Tracks recently processed capture IDs on desktop so retries never create duplicates.
 */
export function hasProcessedCapture(id: string): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const raw = localStorage.getItem(PROCESSED_CAPTURES_KEY);
    if (!raw) return false;
    const ids = JSON.parse(raw) as string[];
    return Array.isArray(ids) && ids.includes(id);
  } catch {
    return false;
  }
}

export function markCaptureProcessed(id: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(PROCESSED_CAPTURES_KEY);
    const ids: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    if (!ids.includes(id)) {
      ids.unshift(id);
      // Keep last 500 capture IDs
      localStorage.setItem(PROCESSED_CAPTURES_KEY, JSON.stringify(ids.slice(0, 500)));
    }
  } catch {
    // ignore
  }
}

// ─── WebRTC P2P Desktop Host ──────────────────────────────────────────

export interface DesktopPeerHostOptions {
  config: PairingConfig;
  getMetadata: () => DesktopSyncMetadata;
  onCapture: (item: PhoneCaptureItem, context?: { protocolVersion: number }) => Promise<Omit<SyncAckPayload, 'id'>>;
  onUpdateCapture?: (req: CaptureUpdateRequest) => Promise<Omit<SyncAckPayload, 'id'>>;
  onStateChange?: (state: SyncConnectionState, connectedPhones: number) => void;
}

const PEER_ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

export async function startDesktopPeerHost(options: DesktopPeerHostOptions): Promise<SyncTransport> {
  const { Peer } = await import('peerjs');
  let destroyed = false;
  let peer: import('peerjs').Peer | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryDelayMs = 2000;
  const authenticatedPeers = new Map<string, import('peerjs').DataConnection>();

  const emitState = (state: SyncConnectionState) => {
    if (!destroyed) {
      options.onStateChange?.(state, authenticatedPeers.size);
    }
  };

  const clearRetry = () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const scheduleRecreate = (explicitDelayMs?: number) => {
    if (destroyed || retryTimer) return;
    const delay = explicitDelayMs ?? retryDelayMs;
    retryDelayMs = Math.min(15_000, Math.round(retryDelayMs * 1.6));
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (!destroyed) createPeer();
    }, delay);
  };

  const createPeer = () => {
    if (destroyed) return;
    if (peer) {
      try {
        peer.destroy();
      } catch {
        // ignore
      }
      peer = null;
    }
    authenticatedPeers.clear();

    const nextPeer = new Peer(getDesktopPeerId(options.config.pairId), {
      debug: 0,
      config: PEER_ICE_CONFIG,
    });
    peer = nextPeer;

    nextPeer.on('open', () => {
      if (destroyed || peer !== nextPeer) return;
      retryDelayMs = 2000;
      emitState(authenticatedPeers.size > 0 ? 'connected' : 'listening');
    });

    nextPeer.on('connection', (conn) => {
      if (destroyed || peer !== nextPeer) return;
      let isAuthed = false;
      let peerProtocolVersion = 1;

      conn.on('data', (raw) => {
        const msg = raw as SyncWireMessage;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'hello') {
          if (msg.secret !== options.config.secret) {
            conn.send({ type: 'reject', reason: 'Invalid pairing secret' } satisfies SyncWireMessage);
            setTimeout(() => conn.close(), 100);
            return;
          }
          isAuthed = true;
          peerProtocolVersion = typeof msg.protocolVersion === 'number' ? msg.protocolVersion : 1;
          authenticatedPeers.set(conn.peer, conn);
          markDesktopPhonePaired(options.config.pairId);
          emitState('connected');
          conn.send({
            type: 'welcome',
            metadata: options.getMetadata(),
          } satisfies SyncWireMessage);
          return;
        }

        if (!isAuthed) {
          conn.send({ type: 'reject', reason: 'Unauthenticated' } satisfies SyncWireMessage);
          return;
        }

        if (msg.type === 'request_metadata') {
          conn.send({
            type: 'metadata',
            metadata: options.getMetadata(),
          } satisfies SyncWireMessage);
          return;
        }

        if (msg.type === 'capture' && msg.item?.id) {
          void (async () => {
            if (!msg.item.forceLog && hasProcessedCapture(msg.item.id)) {
              conn.send({ type: 'ack', id: msg.item.id, status: 'duplicate' } satisfies SyncWireMessage);
              return;
            }
            try {
              const result = await options.onCapture(msg.item, { protocolVersion: peerProtocolVersion });
              // Only mark as processed when actually registered (or duplicate), so unparseable or paused pre-reconciliation captures can be retried later
              if (result.status !== 'unparseable' && result.status !== 'needs_reconciliation_decision') {
                markCaptureProcessed(msg.item.id);
              }
              conn.send({
                type: 'ack',
                id: msg.item.id,
                ...result,
              } satisfies SyncWireMessage);
            } catch (err) {
              console.error('Failed to ingest phone capture:', err);
              conn.send({
                type: 'ack',
                id: msg.item.id,
                status: 'unparseable',
                reason: err instanceof Error ? err.message : 'Failed to process capture',
              } satisfies SyncWireMessage);
            }
          })();
          return;
        }

        if (msg.type === 'update_capture' && msg.id && msg.transactionId && msg.patch) {
          void (async () => {
            if (!options.onUpdateCapture) {
              conn.send({
                type: 'ack',
                id: msg.id,
                status: 'unparseable',
                reason: 'Desktop does not support editing captures yet',
              } satisfies SyncWireMessage);
              return;
            }
            try {
              const result = await options.onUpdateCapture({
                id: msg.id,
                transactionId: msg.transactionId,
                patch: msg.patch,
              });
              conn.send({
                type: 'ack',
                id: msg.id,
                ...result,
              } satisfies SyncWireMessage);
            } catch (err) {
              console.error('Failed to update phone capture:', err);
              conn.send({
                type: 'ack',
                id: msg.id,
                status: 'unparseable',
                reason: err instanceof Error ? err.message : 'Failed to update transaction',
              } satisfies SyncWireMessage);
            }
          })();
        }
      });

      conn.on('close', () => {
        authenticatedPeers.delete(conn.peer);
        emitState(authenticatedPeers.size > 0 ? 'connected' : 'listening');
      });

      conn.on('error', () => {
        authenticatedPeers.delete(conn.peer);
        emitState(authenticatedPeers.size > 0 ? 'connected' : 'listening');
      });
    });

    nextPeer.on('disconnected', () => {
      if (destroyed || peer !== nextPeer) return;
      emitState('offline');
      setTimeout(() => {
        if (!destroyed && peer === nextPeer && !nextPeer.destroyed) {
          try {
            nextPeer.reconnect();
          } catch {
            scheduleRecreate(3000);
          }
        }
      }, 2500);
    });

    nextPeer.on('error', (err) => {
      if (destroyed || peer !== nextPeer) return;
      const errType = (err as { type?: string } | null)?.type;
      console.warn('Desktop P2P peer warning:', errType || err);
      emitState('offline');
      // Recover from transient signaling errors or `unavailable-id` after a fast page reload
      if (
        errType === 'unavailable-id' ||
        errType === 'network' ||
        errType === 'server-error' ||
        errType === 'socket-error' ||
        errType === 'socket-closed'
      ) {
        scheduleRecreate(errType === 'unavailable-id' ? 2500 : 4000);
      }
    });
  };

  const onHostWake = () => {
    if (destroyed) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (!peer || peer.destroyed) {
      clearRetry();
      createPeer();
    } else if (peer.disconnected) {
      try {
        peer.reconnect();
      } catch {
        clearRetry();
        createPeer();
      }
    }
  };

  const onBeforeUnload = () => {
    try {
      peer?.destroy();
    } catch {
      // ignore
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', onHostWake);
    window.addEventListener('pagehide', onBeforeUnload);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onHostWake);
  }

  createPeer();

  return {
    broadcastMetadata(metadata: DesktopSyncMetadata) {
      if (destroyed) return;
      for (const conn of authenticatedPeers.values()) {
        if (conn.open) {
          try {
            conn.send({ type: 'metadata', metadata } satisfies SyncWireMessage);
          } catch {
            // ignore broken peer channel
          }
        }
      }
    },
    destroy() {
      destroyed = true;
      clearRetry();
      authenticatedPeers.clear();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onHostWake);
        window.removeEventListener('pagehide', onBeforeUnload);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onHostWake);
      }
      try {
        peer?.destroy();
      } catch {
        // ignore
      }
      peer = null;
    },
  };
}

// ─── WebRTC P2P Mobile Client ─────────────────────────────────────────

export interface MobilePeerClient {
  sendCapture(item: PhoneCaptureItem): boolean;
  sendUpdate(id: string, transactionId: string, patch: CaptureManualValues): boolean;
  reconnectNow(): void;
  destroy(): void;
}

export interface MobilePeerClientOptions {
  config: PairingConfig;
  onStateChange: (state: SyncConnectionState) => void;
  onMetadata: (meta: DesktopSyncMetadata) => void;
  onAck: (ack: SyncAckPayload) => void;
  onRejected: (reason: string) => void;
}

export async function startMobilePeerClient(options: MobilePeerClientOptions): Promise<MobilePeerClient> {
  const { Peer } = await import('peerjs');
  let destroyed = false;
  let peer: import('peerjs').Peer | null = null;
  let activeConn: import('peerjs').DataConnection | null = null;
  let isAuthed = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffMs = 2000;

  const clearHandshakeTimer = () => {
    if (handshakeTimer) {
      clearTimeout(handshakeTimer);
      handshakeTimer = null;
    }
  };

  const closeActiveConn = () => {
    clearHandshakeTimer();
    if (activeConn) {
      const old = activeConn;
      activeConn = null;
      isAuthed = false;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
  };

  const scheduleReconnect = (explicitDelayMs?: number) => {
    if (destroyed || retryTimer) return;
    const delayMs = explicitDelayMs ?? backoffMs;
    backoffMs = Math.min(15_000, Math.round(backoffMs * 1.6));
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (!destroyed) connectToDesktop();
    }, delayMs);
  };

  const initPeer = () => {
    if (destroyed) return;
    closeActiveConn();
    if (peer) {
      try {
        peer.destroy();
      } catch {
        // ignore
      }
      peer = null;
    }

    const nextPeer = new Peer({
      debug: 0,
      config: PEER_ICE_CONFIG,
    });
    peer = nextPeer;

    nextPeer.on('open', () => {
      if (destroyed || peer !== nextPeer) return;
      connectToDesktop();
    });

    nextPeer.on('error', (err) => {
      if (destroyed || peer !== nextPeer) return;
      const errType = (err as { type?: string } | null)?.type;
      console.warn('Mobile P2P peer warning:', errType || err);
      closeActiveConn();
      options.onStateChange('offline');
      if (
        errType === 'network' ||
        errType === 'server-error' ||
        errType === 'socket-error' ||
        errType === 'socket-closed'
      ) {
        scheduleReconnect(4000);
      } else {
        scheduleReconnect(5000);
      }
    });

    nextPeer.on('disconnected', () => {
      if (destroyed || peer !== nextPeer) return;
      closeActiveConn();
      options.onStateChange('offline');
      setTimeout(() => {
        if (!destroyed && peer === nextPeer && !nextPeer.destroyed) {
          try {
            nextPeer.reconnect();
          } catch {
            scheduleReconnect(4000);
          }
        }
      }, 2000);
    });
  };

  const connectToDesktop = () => {
    if (destroyed) return;
    if (!peer || peer.destroyed) {
      initPeer();
      return;
    }
    if (!peer.open) {
      if (peer.disconnected) {
        try {
          peer.reconnect();
        } catch {
          initPeer();
        }
      } else {
        scheduleReconnect(3000);
      }
      return;
    }
    const isActiveConnHealthy = () => {
      if (!activeConn || !activeConn.open || !isAuthed) return false;
      const pc = (activeConn as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
      if (pc && (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'closed')) {
        return false;
      }
      return true;
    };

    if (isActiveConnHealthy()) {
      // Pull fresh balances/metadata in case a desktop push was missed while the mobile tab slept
      try {
        activeConn?.send({ type: 'request_metadata' } satisfies SyncWireMessage);
      } catch {
        // ignore
      }
      return;
    }

    closeActiveConn();
    options.onStateChange('connecting');
    try {
      const conn = peer.connect(getDesktopPeerId(options.config.pairId), {
        reliable: true,
      });
      activeConn = conn;
      isAuthed = false;

      // Guard against WebRTC ICE negotiation hanging indefinitely on mobile networks
      handshakeTimer = setTimeout(() => {
        if (!destroyed && activeConn === conn && !isAuthed) {
          closeActiveConn();
          options.onStateChange('offline');
          scheduleReconnect(4000);
        }
      }, 10_000);

      conn.on('open', () => {
        if (destroyed || activeConn !== conn) return;
        conn.send({
          type: 'hello',
          secret: options.config.secret,
          deviceName: typeof navigator !== 'undefined' ? navigator.platform : 'Phone',
          protocolVersion: 2,
        } satisfies SyncWireMessage);
      });

      conn.on('data', (raw) => {
        if (destroyed || activeConn !== conn) return;
        const msg = raw as SyncWireMessage;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'welcome') {
          clearHandshakeTimer();
          isAuthed = true;
          backoffMs = 2000;
          saveCachedMobileMetadata(msg.metadata);
          options.onMetadata(msg.metadata);
          options.onStateChange('connected');
        } else if (msg.type === 'metadata') {
          saveCachedMobileMetadata(msg.metadata);
          options.onMetadata(msg.metadata);
        } else if (msg.type === 'reject') {
          clearHandshakeTimer();
          isAuthed = false;
          options.onStateChange('error');
          options.onRejected(msg.reason);
        } else if (msg.type === 'ack') {
          options.onAck({
            id: msg.id,
            status: msg.status,
            summary: msg.summary,
            transactionId: msg.transactionId,
            amount: msg.amount,
            currency: msg.currency,
            description: msg.description,
            txType: msg.txType,
            accountName: msg.accountName,
            usedOcrFallback: msg.usedOcrFallback,
            reconciled: msg.reconciled,
            lastReconciliationAt: msg.lastReconciliationAt,
            reason: msg.reason,
          });
        }
      });

      conn.on('close', () => {
        if (activeConn !== conn) return;
        clearHandshakeTimer();
        isAuthed = false;
        activeConn = null;
        options.onStateChange('offline');
        scheduleReconnect(4000);
      });

      conn.on('error', () => {
        if (activeConn !== conn) return;
        clearHandshakeTimer();
        isAuthed = false;
        activeConn = null;
        options.onStateChange('offline');
        scheduleReconnect(5000);
      });
    } catch {
      closeActiveConn();
      options.onStateChange('offline');
      scheduleReconnect(5000);
    }
  };

  const onVisibilityOrOnline = () => {
    if (!destroyed && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
      backoffMs = 2000;
      connectToDesktop();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', onVisibilityOrOnline);
    window.addEventListener('focus', onVisibilityOrOnline);
    window.addEventListener('pageshow', onVisibilityOrOnline);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityOrOnline);
  }

  initPeer();

  return {
    sendCapture(item: PhoneCaptureItem): boolean {
      if (!activeConn || !activeConn.open || !isAuthed) return false;
      try {
        activeConn.send({ type: 'capture', item } satisfies SyncWireMessage);
        return true;
      } catch {
        return false;
      }
    },
    sendUpdate(id: string, transactionId: string, patch: CaptureManualValues): boolean {
      if (!activeConn || !activeConn.open || !isAuthed) return false;
      try {
        activeConn.send({ type: 'update_capture', id, transactionId, patch } satisfies SyncWireMessage);
        return true;
      } catch {
        return false;
      }
    },
    reconnectNow() {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      backoffMs = 2000;
      if (!peer || peer.destroyed) {
        initPeer();
        return;
      }
      if (peer.disconnected) {
        try {
          peer.reconnect();
        } catch {
          initPeer();
          return;
        }
      }
      connectToDesktop();
    },
    destroy() {
      destroyed = true;
      if (retryTimer) clearTimeout(retryTimer);
      closeActiveConn();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onVisibilityOrOnline);
        window.removeEventListener('focus', onVisibilityOrOnline);
        window.removeEventListener('pageshow', onVisibilityOrOnline);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityOrOnline);
      }
      try {
        peer?.destroy();
      } catch {
        // ignore
      }
      peer = null;
    },
  };
}

export function buildDesktopMetadata(
  accounts: Account[],
  baseCurrency: Currency,
  currentCashInBase?: number,
  lastReconciliationAt?: string | null,
): DesktopSyncMetadata {
  const summaries: SyncedAccountSummary[] = accounts
    .map(a => {
      const balanceInBase = Math.round(convertCurrency(a.balance, a.currency, baseCurrency) * 100) / 100;
      return {
        id: a.id,
        name: a.name,
        currency: a.currency,
        balance: Math.round(a.balance * 100) / 100,
        balanceInBase,
        excludeFromProjection: Boolean(a.excludeFromProjection),
      };
    })
    .sort((a, b) => (b.balanceInBase ?? 0) - (a.balanceInBase ?? 0));

  const accountsTotalInBase =
    Math.round(
      summaries
        .filter(a => !a.excludeFromProjection)
        .reduce((sum, a) => sum + (a.balanceInBase ?? 0), 0) * 100,
    ) / 100;

  const visibleTotalInBase =
    typeof currentCashInBase === 'number' && Number.isFinite(currentCashInBase)
      ? Math.round(currentCashInBase * 100) / 100
      : accountsTotalInBase;

  const todoistToken =
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('budgetTracker_todoistToken')?.trim() || undefined
      : undefined;
  const todoistInboxId =
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('budgetTracker_todoistInboxId')?.trim() || undefined
      : undefined;

  return {
    accounts: summaries,
    baseCurrency,
    visibleTotalInBase,
    updatedAt: new Date().toISOString(),
    ...(lastReconciliationAt ? { lastReconciliationAt } : {}),
    ...(todoistToken ? { todoistToken } : {}),
    ...(todoistInboxId ? { todoistInboxId } : {}),
  };
}
