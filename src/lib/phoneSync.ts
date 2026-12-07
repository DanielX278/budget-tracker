/**
 * Zero-account Phone <-> Desktop P2P pairing and capture sync powered by WebRTC (PeerJS).
 *
 * Designed behind a clean `SyncTransport` interface so an optional E2EE cloud relay
 * can be swapped in later without changing any UI code.
 */
import type { Account, Currency } from './types';
import type { PhoneCaptureItem } from './mobileOutbox';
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

export type SyncWireMessage =
  | { type: 'hello'; secret: string; deviceName?: string }
  | { type: 'welcome'; metadata: DesktopSyncMetadata }
  | { type: 'metadata'; metadata: DesktopSyncMetadata }
  | { type: 'reject'; reason: string }
  | { type: 'capture'; item: PhoneCaptureItem }
  | { type: 'ack'; id: string; summary?: string };

export interface SyncTransport {
  destroy(): void;
  broadcastMetadata?(metadata: DesktopSyncMetadata): void;
}

const DESKTOP_PAIRING_KEY = 'budgetTracker_desktopPairing';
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
  }
  return next;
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
  onCapture: (item: PhoneCaptureItem) => Promise<{ summary?: string }>;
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
  const authenticatedPeers = new Map<string, import('peerjs').DataConnection>();
  const peer = new Peer(getDesktopPeerId(options.config.pairId), {
    debug: 0,
    config: PEER_ICE_CONFIG,
  });

  const emitState = (state: SyncConnectionState) => {
    if (!destroyed) {
      options.onStateChange?.(state, authenticatedPeers.size);
    }
  };

  peer.on('open', () => {
    emitState(authenticatedPeers.size > 0 ? 'connected' : 'listening');
  });

  peer.on('connection', (conn) => {
    let isAuthed = false;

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
        authenticatedPeers.set(conn.peer, conn);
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

      if (msg.type === 'capture' && msg.item?.id) {
        void (async () => {
          if (hasProcessedCapture(msg.item.id)) {
            conn.send({ type: 'ack', id: msg.item.id } satisfies SyncWireMessage);
            return;
          }
          try {
            const result = await options.onCapture(msg.item);
            markCaptureProcessed(msg.item.id);
            conn.send({
              type: 'ack',
              id: msg.item.id,
              summary: result.summary,
            } satisfies SyncWireMessage);
          } catch (err) {
            console.error('Failed to ingest phone capture:', err);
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

  peer.on('disconnected', () => {
    emitState('offline');
    if (!destroyed) {
      setTimeout(() => {
        if (!destroyed && !peer.destroyed) {
          try {
            peer.reconnect();
          } catch {
            // ignore
          }
        }
      }, 3000);
    }
  });

  peer.on('error', (err) => {
    // 'unavailable-id' can happen on fast hot-reload; treat gracefully
    console.warn('Desktop P2P peer warning:', err?.type || err);
    emitState('offline');
  });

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
      authenticatedPeers.clear();
      try {
        peer.destroy();
      } catch {
        // ignore
      }
    },
  };
}

// ─── WebRTC P2P Mobile Client ─────────────────────────────────────────

export interface MobilePeerClient {
  sendCapture(item: PhoneCaptureItem): boolean;
  reconnectNow(): void;
  destroy(): void;
}

export interface MobilePeerClientOptions {
  config: PairingConfig;
  onStateChange: (state: SyncConnectionState) => void;
  onMetadata: (meta: DesktopSyncMetadata) => void;
  onAck: (id: string, summary?: string) => void;
  onRejected: (reason: string) => void;
}

export async function startMobilePeerClient(options: MobilePeerClientOptions): Promise<MobilePeerClient> {
  const { Peer } = await import('peerjs');
  let destroyed = false;
  let activeConn: import('peerjs').DataConnection | null = null;
  let isAuthed = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffMs = 2000;

  const peer = new Peer({
    debug: 0,
    config: PEER_ICE_CONFIG,
  });

  const scheduleReconnect = (explicitDelayMs?: number) => {
    if (destroyed || retryTimer) return;
    const delayMs = explicitDelayMs ?? backoffMs;
    backoffMs = Math.min(15_000, Math.round(backoffMs * 1.6));
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (!destroyed) connectToDesktop();
    }, delayMs);
  };

  const connectToDesktop = () => {
    if (destroyed || peer.destroyed || !peer.open) return;
    if (activeConn && activeConn.open && isAuthed) return;

    options.onStateChange('connecting');
    try {
      const conn = peer.connect(getDesktopPeerId(options.config.pairId), {
        reliable: true,
      });
      activeConn = conn;
      isAuthed = false;

      conn.on('open', () => {
        conn.send({
          type: 'hello',
          secret: options.config.secret,
          deviceName: typeof navigator !== 'undefined' ? navigator.platform : 'Phone',
        } satisfies SyncWireMessage);
      });

      conn.on('data', (raw) => {
        const msg = raw as SyncWireMessage;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'welcome') {
          isAuthed = true;
          backoffMs = 2000;
          saveCachedMobileMetadata(msg.metadata);
          options.onMetadata(msg.metadata);
          options.onStateChange('connected');
        } else if (msg.type === 'metadata') {
          saveCachedMobileMetadata(msg.metadata);
          options.onMetadata(msg.metadata);
        } else if (msg.type === 'reject') {
          isAuthed = false;
          options.onStateChange('error');
          options.onRejected(msg.reason);
        } else if (msg.type === 'ack') {
          options.onAck(msg.id, msg.summary);
        }
      });

      conn.on('close', () => {
        isAuthed = false;
        if (activeConn === conn) activeConn = null;
        options.onStateChange('offline');
        scheduleReconnect(4000);
      });

      conn.on('error', () => {
        isAuthed = false;
        if (activeConn === conn) activeConn = null;
        options.onStateChange('offline');
        scheduleReconnect(5000);
      });
    } catch {
      options.onStateChange('offline');
      scheduleReconnect(5000);
    }
  };

  peer.on('open', () => {
    connectToDesktop();
  });

  peer.on('error', () => {
    isAuthed = false;
    options.onStateChange('offline');
    scheduleReconnect(5000);
  });

  peer.on('disconnected', () => {
    isAuthed = false;
    options.onStateChange('offline');
    if (!destroyed && !peer.destroyed) {
      setTimeout(() => {
        if (!destroyed && !peer.destroyed) {
          try {
            peer.reconnect();
          } catch {
            scheduleReconnect(5000);
          }
        }
      }, 2000);
    }
  });

  const onVisibilityOrOnline = () => {
    if (!destroyed && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
      connectToDesktop();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', onVisibilityOrOnline);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityOrOnline);
  }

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
    reconnectNow() {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      backoffMs = 2000;
      if (peer.disconnected && !peer.destroyed) {
        try {
          peer.reconnect();
        } catch {
          // fall through to connectToDesktop
        }
      }
      connectToDesktop();
    },
    destroy() {
      destroyed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onVisibilityOrOnline);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityOrOnline);
      }
      try {
        activeConn?.close();
        peer.destroy();
      } catch {
        // ignore
      }
    },
  };
}

export function buildDesktopMetadata(accounts: Account[], baseCurrency: Currency): DesktopSyncMetadata {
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

  const visibleTotalInBase =
    Math.round(
      summaries
        .filter(a => !a.excludeFromProjection)
        .reduce((sum, a) => sum + (a.balanceInBase ?? 0), 0) * 100,
    ) / 100;

  return {
    accounts: summaries,
    baseCurrency,
    visibleTotalInBase,
    updatedAt: new Date().toISOString(),
  };
}
