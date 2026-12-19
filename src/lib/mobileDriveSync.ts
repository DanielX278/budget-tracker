/**
 * Persistent Async Google Drive Sync Engine for the Quick Capture PWA (iOS & Android).
 *
 * Implements the exact `COMPANION_APP_SPEC.md` wire contract shared with Desktop
 * (`src/lib/googleDriveSync.ts`), Android (`android/`), and native iOS (`ios/`):
 *   - Reads `Budget Tracker/vault/meta.json` (accounts, live balances, vaultId, desktopLabel)
 *   - Uploads `Budget Tracker/inbox/capture_<stamp>_<shortId>.json` (`capture_envelope: 1`)
 *
 * Auth strategy:
 *   1. If `VITE_GDRIVE_OAUTH_PROXY_URL` is configured (free Cloudflare Worker), uses
 *      OAuth 2.0 Authorization Code + PKCE + Refresh Tokens — stays signed in permanently
 *      across refreshes, restarts, and weeks of use, identical to iOS Keychain.
 *   2. Otherwise, automatically falls back to Google Identity Services (1-tap sign-in,
 *      1-hour access token with automatic silent refresh attempt).
 */

import {
  GDRIVE_SCOPE,
  getGoogleDriveClientId,
  requestGoogleDriveToken,
} from './googleDriveSync';
import {
  listOutboxItems,
  markOutboxItemFailed,
  markOutboxItemSynced,
  type PhoneCaptureItem,
} from './mobileOutbox';
import type { PairingQrPayload } from './pairingQr';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';

const ENV_OAUTH_PROXY_URL: string =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GDRIVE_OAUTH_PROXY_URL) || '';

const STORAGE_PREFS_KEY = 'budgetTracker_pwaCompanionPrefs_v1';
const STORAGE_TOKENS_KEY = 'budgetTracker_pwaDriveTokens_v1';
const STORAGE_META_KEY = 'budgetTracker_pwaVaultMeta_v1';
const STORAGE_PKCE_KEY = 'budgetTracker_pwaOAuthPkce_v1';

const IDB_NAME = 'budgetTrackerPwaState';
const IDB_STORE = 'kv';

export interface SyncedAccount {
  id: string;
  name: string;
  currency: string;
  balance?: number;
  balanceInBase?: number;
  excludeFromProjection?: boolean;
}

export interface SyncedVaultMeta {
  schemaVersion?: number;
  vaultId?: string;
  desktopLabel?: string;
  updatedAt?: string;
  baseCurrency: string;
  visibleTotalInBase?: number;
  lastReconciliationAt?: string;
  accounts: SyncedAccount[];
}

export interface MobileDriveTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAtMs: number;
  email?: string;
  folders?: {
    rootId: string;
    vaultId: string;
    inboxId: string;
  };
}

export interface MobileCompanionPrefs {
  hasCompletedOnboarding: boolean;
  pairedVaultId?: string;
  pairedDesktopName?: string;
  driveEmail?: string;
  lastSyncEpoch?: number;
  oauthProxyUrl?: string;
}

interface PendingPkceState {
  state: string;
  verifier: string;
  redirectUri: string;
  expectedPairing?: PairingQrPayload | null;
  createdAt: number;
}

export type AtmosphereTheme = 'ocean' | 'surplus' | 'triage' | 'alert';

export function getVisibleAccounts(meta: SyncedVaultMeta | null): SyncedAccount[] {
  if (!meta?.accounts) return [];
  return meta.accounts.filter((a) => !a.excludeFromProjection);
}

export function getOAuthProxyUrl(): string {
  const saved = loadCompanionPrefs().oauthProxyUrl?.trim();
  const raw = saved || ENV_OAUTH_PROXY_URL.trim();
  return raw.replace(/\/+$/, '');
}

export function hasPersistentOAuthProxy(): boolean {
  return getOAuthProxyUrl().length > 0;
}

// ─── Resilient Storage (localStorage + IndexedDB mirror) ─────────────

function openKvDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(key: string, value: unknown): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openKvDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const req = tx.objectStore(IDB_STORE).put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

async function idbGet<T>(key: string): Promise<T | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openKvDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbDelete(key: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openKvDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const req = tx.objectStore(IDB_STORE).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

function readLs<T>(key: string): T | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLs(key: string, value: unknown): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

function removeLs(key: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function loadCompanionPrefs(): MobileCompanionPrefs {
  const saved = readLs<Partial<MobileCompanionPrefs>>(STORAGE_PREFS_KEY);
  return {
    hasCompletedOnboarding: Boolean(saved?.hasCompletedOnboarding),
    pairedVaultId: saved?.pairedVaultId,
    pairedDesktopName: saved?.pairedDesktopName,
    driveEmail: saved?.driveEmail,
    lastSyncEpoch: saved?.lastSyncEpoch,
    oauthProxyUrl: saved?.oauthProxyUrl,
  };
}

export function updateCompanionPrefs(
  patch: Partial<MobileCompanionPrefs> | ((prev: MobileCompanionPrefs) => MobileCompanionPrefs),
): MobileCompanionPrefs {
  const prev = loadCompanionPrefs();
  const next = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch };
  writeLs(STORAGE_PREFS_KEY, next);
  void idbPut(STORAGE_PREFS_KEY, next);
  return next;
}

export function loadMobileDriveTokens(): MobileDriveTokens | null {
  const saved = readLs<Partial<MobileDriveTokens>>(STORAGE_TOKENS_KEY);
  if (!saved?.accessToken || typeof saved.expiresAtMs !== 'number') return null;
  return saved as MobileDriveTokens;
}

export function saveMobileDriveTokens(tokens: MobileDriveTokens): void {
  writeLs(STORAGE_TOKENS_KEY, tokens);
  void idbPut(STORAGE_TOKENS_KEY, tokens);
}

export function clearMobileDriveTokens(): void {
  removeLs(STORAGE_TOKENS_KEY);
  void idbDelete(STORAGE_TOKENS_KEY);
}

export function loadCachedVaultMeta(): SyncedVaultMeta | null {
  const saved = readLs<SyncedVaultMeta>(STORAGE_META_KEY);
  if (!saved || !saved.baseCurrency || !Array.isArray(saved.accounts)) return null;
  return saved;
}

export function saveCachedVaultMeta(meta: SyncedVaultMeta): void {
  writeLs(STORAGE_META_KEY, meta);
  void idbPut(STORAGE_META_KEY, meta);
}

/**
 * Restores prefs, tokens, and cached vault meta from IndexedDB if iOS Safari
 * cleared localStorage while keeping IndexedDB intact.
 */
export async function hydrateMobileStateFromIdb(): Promise<{
  prefs: MobileCompanionPrefs;
  tokens: MobileDriveTokens | null;
  meta: SyncedVaultMeta | null;
}> {
  let prefs = loadCompanionPrefs();
  let tokens = loadMobileDriveTokens();
  let meta = loadCachedVaultMeta();

  if (!tokens) {
    const restored = await idbGet<MobileDriveTokens>(STORAGE_TOKENS_KEY);
    if (restored?.accessToken) {
      tokens = restored;
      writeLs(STORAGE_TOKENS_KEY, restored);
    }
  }
  if (!prefs.driveEmail && !prefs.hasCompletedOnboarding) {
    const restoredPrefs = await idbGet<MobileCompanionPrefs>(STORAGE_PREFS_KEY);
    if (restoredPrefs) {
      prefs = restoredPrefs;
      writeLs(STORAGE_PREFS_KEY, restoredPrefs);
    }
  }
  if (!meta) {
    const restoredMeta = await idbGet<SyncedVaultMeta>(STORAGE_META_KEY);
    if (restoredMeta?.baseCurrency) {
      meta = restoredMeta;
      writeLs(STORAGE_META_KEY, restoredMeta);
    }
  }

  return { prefs, tokens, meta };
}

export function isDriveConnected(): boolean {
  const tokens = loadMobileDriveTokens();
  if (!tokens) return false;
  if (tokens.refreshToken && hasPersistentOAuthProxy()) return true;
  return Boolean(tokens.accessToken);
}

export function isAccessTokenFresh(tokens: MobileDriveTokens | null): boolean {
  if (!tokens?.accessToken) return false;
  return Date.now() < tokens.expiresAtMs - 60_000;
}

export function disconnectMobileDrive(): void {
  clearMobileDriveTokens();
  removeLs(STORAGE_META_KEY);
  void idbDelete(STORAGE_META_KEY);
  updateCompanionPrefs((prev) => ({
    ...prev,
    pairedVaultId: undefined,
    pairedDesktopName: undefined,
    driveEmail: undefined,
    lastSyncEpoch: undefined,
  }));
}

// ─── PKCE & OAuth 2.0 Helpers ────────────────────────────────────────

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateRandomBase64Url(length = 32): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function computeS256Challenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

function getCaptureRedirectUri(): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  return url.toString();
}

async function fetchUserEmail(accessToken: string): Promise<string | undefined> {
  try {
    const res = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { email?: string };
    return data.email;
  } catch {
    return undefined;
  }
}

/**
 * Starts Google Drive sign-in:
 * - If Cloudflare OAuth proxy is configured, redirects through Google OAuth 2.0
 *   Authorization Code + PKCE (`access_type=offline`, `prompt=consent`) to obtain a
 *   permanent refresh token. Returns `'redirecting'`.
 * - Otherwise uses Google Identity Services popup and completes immediately.
 */
export async function connectMobileGoogleDrive(
  expectedPairing?: PairingQrPayload | null,
): Promise<{ status: 'connected' | 'redirecting'; error?: string }> {
  const clientId = getGoogleDriveClientId();
  if (!clientId) {
    return { status: 'connected', error: 'Google Drive sign-in is not configured in this build.' };
  }

  const proxyUrl = getOAuthProxyUrl();
  if (proxyUrl) {
    const verifier = generateRandomBase64Url(32);
    const challenge = await computeS256Challenge(verifier);
    const state = generateRandomBase64Url(16);
    const redirectUri = getCaptureRedirectUri();

    const pkce: PendingPkceState = {
      state,
      verifier,
      redirectUri,
      expectedPairing: expectedPairing ?? null,
      createdAt: Date.now(),
    };
    writeLs(STORAGE_PKCE_KEY, pkce);

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: GDRIVE_SCOPE,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent',
      state,
    });

    window.location.assign(`${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`);
    return { status: 'redirecting' };
  }

  // Fallback: Google Identity Services (works without Cloudflare Worker)
  try {
    const gisSession = await requestGoogleDriveToken({
      clientId,
      interactive: true,
      loginHint: loadCompanionPrefs().driveEmail,
    });
    const tokens: MobileDriveTokens = {
      accessToken: gisSession.accessToken,
      expiresAtMs: gisSession.expiresAtMs,
      email: gisSession.email,
    };
    saveMobileDriveTokens(tokens);
    const verifyErr = await finalizeDriveConnection(tokens, expectedPairing);
    if (verifyErr) {
      return { status: 'connected', error: verifyErr };
    }
    return { status: 'connected' };
  } catch (err) {
    return {
      status: 'connected',
      error: err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.',
    };
  }
}

/**
 * Completes the Authorization Code + PKCE callback if `capture.html?code=...&state=...`
 * is present in the URL. Safe to call on every app load.
 */
export async function completePendingOAuthRedirect(): Promise<{
  handled: boolean;
  error?: string;
  paired?: boolean;
}> {
  if (typeof window === 'undefined') return { handled: false };
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const oauthError = url.searchParams.get('error');

  if (!code && !oauthError) return { handled: false };

  // Strip OAuth query parameters immediately so refresh never re-submits the code
  url.searchParams.delete('code');
  url.searchParams.delete('state');
  url.searchParams.delete('scope');
  url.searchParams.delete('authuser');
  url.searchParams.delete('prompt');
  url.searchParams.delete('error');
  window.history.replaceState(null, '', url.toString());

  if (oauthError) {
    removeLs(STORAGE_PKCE_KEY);
    return {
      handled: true,
      error: oauthError === 'access_denied' ? 'Google Sign-In was cancelled.' : `Google Sign-In error: ${oauthError}`,
    };
  }

  const pkce = readLs<PendingPkceState>(STORAGE_PKCE_KEY);
  removeLs(STORAGE_PKCE_KEY);

  if (!pkce || !code || pkce.state !== state) {
    return { handled: true, error: 'Sign-in session expired. Please try connecting again.' };
  }

  const proxyUrl = getOAuthProxyUrl();
  if (!proxyUrl) {
    return { handled: true, error: 'OAuth refresh proxy URL is missing.' };
  }

  try {
    const res = await fetch(`${proxyUrl}/oauth/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        codeVerifier: pkce.verifier,
        redirectUri: pkce.redirectUri,
      }),
    });
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
      error?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || data.error || 'Could not exchange Google authorization code.');
    }

    const expiresIn = Number(data.expires_in) || 3500;
    const email = await fetchUserEmail(data.access_token);
    const existing = loadMobileDriveTokens();
    const tokens: MobileDriveTokens = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || existing?.refreshToken,
      expiresAtMs: Date.now() + expiresIn * 1000,
      email: email || existing?.email,
    };
    saveMobileDriveTokens(tokens);

    const verifyErr = await finalizeDriveConnection(tokens, pkce.expectedPairing);
    if (verifyErr) {
      return { handled: true, error: verifyErr };
    }
    return { handled: true, paired: true };
  } catch (err) {
    return {
      handled: true,
      error: err instanceof Error ? err.message : 'Could not complete Google Sign-In.',
    };
  }
}

async function finalizeDriveConnection(
  tokens: MobileDriveTokens,
  expectedPairing?: PairingQrPayload | null,
): Promise<string | null> {
  const folders = await ensureDriveFolders(tokens.accessToken);
  tokens.folders = folders;
  saveMobileDriveTokens(tokens);

  const remoteMeta = await downloadVaultMeta(folders, tokens.accessToken).catch(() => null);
  if (expectedPairing && remoteMeta?.vaultId && remoteMeta.vaultId !== expectedPairing.vaultId) {
    clearMobileDriveTokens();
    return `We couldn't find ${expectedPairing.desktopLabel}'s folder in this Google account. Sign into the same Google account you used on your computer.`;
  }

  if (remoteMeta) {
    saveCachedVaultMeta(remoteMeta);
  }

  updateCompanionPrefs((prev) => ({
    ...prev,
    driveEmail: tokens.email || prev.driveEmail || 'Google Drive',
    pairedVaultId: expectedPairing?.vaultId || remoteMeta?.vaultId || prev.pairedVaultId,
    pairedDesktopName:
      remoteMeta?.desktopLabel || expectedPairing?.desktopLabel || prev.pairedDesktopName || 'your computer',
    lastSyncEpoch: Math.floor(Date.now() / 1000),
  }));

  return null;
}

/**
 * Returns a fresh Google Drive access token, refreshing silently via the Cloudflare Worker
 * (or silent GIS) when expired.
 */
export async function getValidMobileAccessToken(allowInteractive = false): Promise<string> {
  const tokens = loadMobileDriveTokens();
  if (!tokens) {
    throw new Error('Google Drive is not connected.');
  }
  if (isAccessTokenFresh(tokens)) {
    return tokens.accessToken;
  }

  const proxyUrl = getOAuthProxyUrl();
  if (proxyUrl && tokens.refreshToken) {
    const res = await fetch(`${proxyUrl}/oauth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: tokens.refreshToken }),
    });
    const data = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(
        data.error === 'invalid_grant'
          ? 'Google Drive session was revoked. Tap Settings to sign in again.'
          : data.error_description || 'Could not refresh Google Drive token.',
      );
    }
    const updated: MobileDriveTokens = {
      ...tokens,
      accessToken: data.access_token,
      expiresAtMs: Date.now() + (Number(data.expires_in) || 3500) * 1000,
    };
    saveMobileDriveTokens(updated);
    return updated.accessToken;
  }

  // Fallback: attempt silent (or interactive if explicitly requested) GIS token renewal
  const renewed = await requestGoogleDriveToken({
    interactive: allowInteractive,
    loginHint: tokens.email || loadCompanionPrefs().driveEmail,
  });
  const updated: MobileDriveTokens = {
    ...tokens,
    accessToken: renewed.accessToken,
    expiresAtMs: renewed.expiresAtMs,
    email: renewed.email || tokens.email,
  };
  saveMobileDriveTokens(updated);
  return updated.accessToken;
}

// ─── Drive REST v3 Primitives ────────────────────────────────────────

async function driveRequest(
  url: string,
  token: string,
  init?: RequestInit,
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    throw new Error('Google Drive session expired. Tap Sync to reconnect.');
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google Drive error (${res.status})${text ? `: ${text.slice(0, 120)}` : ''}`);
  }
  return res;
}

async function findFirstFileId(query: string, token: string): Promise<string | null> {
  const params = new URLSearchParams({
    q: query,
    fields: 'files(id,name,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '1',
  });
  const res = await driveRequest(`${DRIVE_API}/files?${params.toString()}`, token);
  const data = (await res.json()) as { files?: Array<{ id?: string }> };
  return data.files?.[0]?.id ?? null;
}

async function findOrCreateFolder(
  name: string,
  parentId: string | null,
  token: string,
): Promise<string> {
  const escaped = name.replace(/'/g, "\\'");
  const parentClause = parentId ? ` and '${parentId}' in parents` : " and 'root' in parents";
  const query = `mimeType = 'application/vnd.google-apps.folder' and name = '${escaped}'${parentClause} and trashed = false`;
  const existing = await findFirstFileId(query, token);
  if (existing) return existing;

  const payload: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) payload.parents = [parentId];

  const res = await driveRequest(`${DRIVE_API}/files?fields=id`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { id?: string };
  if (!data.id) throw new Error(`Could not create Drive folder "${name}"`);
  return data.id;
}

export async function ensureDriveFolders(
  token: string,
): Promise<{ rootId: string; vaultId: string; inboxId: string }> {
  const rootId = await findOrCreateFolder('Budget Tracker', null, token);
  const vaultId = await findOrCreateFolder('vault', rootId, token);
  const inboxId = await findOrCreateFolder('inbox', rootId, token);
  return { rootId, vaultId, inboxId };
}

export async function downloadVaultMeta(
  folders: { vaultId: string },
  token: string,
): Promise<SyncedVaultMeta | null> {
  const q = `name = 'meta.json' and '${folders.vaultId}' in parents and trashed = false`;
  const fileId = await findFirstFileId(q, token);
  if (!fileId) return null;
  const res = await driveRequest(`${DRIVE_API}/files/${fileId}?alt=media`, token);
  const data = (await res.json()) as SyncedVaultMeta;
  if (!data || !data.baseCurrency || !Array.isArray(data.accounts)) return null;
  return data;
}

function buildEnvelopePayload(item: PhoneCaptureItem, vaultId?: string): Record<string, unknown> {
  const wireKind = item.kind === 'share' ? 'text' : item.kind;
  const envelope: Record<string, unknown> = {
    capture_envelope: 1,
    id: `pwa_${item.id}`,
    createdAt: item.createdAt,
    kind: wireKind,
  };
  if (vaultId) envelope.vaultId = vaultId;
  if (item.accountHint) envelope.accountHint = item.accountHint;

  if (wireKind === 'text') {
    const content = (item.text ?? item.previewSummary ?? '').trim();
    envelope.text = content;
    envelope.noteText = content;
  } else {
    if (item.text?.trim()) {
      envelope.noteText = item.text.trim();
    }
    if (wireKind === 'image' && item.imageBase64) {
      envelope.imageBase64 = item.imageBase64;
      envelope.imageMimeType = item.imageMimeType || 'image/jpeg';
    } else if ((wireKind === 'file' || wireKind === 'audio') && item.fileBase64) {
      envelope.fileBase64 = item.fileBase64;
      envelope.fileMimeType = item.fileMimeType || 'application/octet-stream';
      if (item.fileName) envelope.fileName = item.fileName;
    }
  }
  return envelope;
}

function buildWireFilename(item: PhoneCaptureItem): string {
  const stamp = item.createdAt.replace(/[:.]/g, '-').slice(0, 19);
  const shortId = item.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'item';
  return `capture_${stamp}_${shortId}.json`;
}

async function uploadInboxJson(
  filename: string,
  jsonText: string,
  inboxId: string,
  token: string,
): Promise<string> {
  const boundary = `bt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const metadata = JSON.stringify({
    name: filename,
    parents: [inboxId],
    mimeType: 'application/json',
  });
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonText}\r\n` +
    `--${boundary}--`;

  const res = await driveRequest(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`,
    token,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  const data = (await res.json()) as { id?: string };
  if (!data.id) throw new Error('Drive upload succeeded without returning a file ID.');
  return data.id;
}

// ─── Full Sync Cycle ─────────────────────────────────────────────────

export interface MobileSyncResult {
  meta: SyncedVaultMeta | null;
  uploadedCount: number;
  failedCount: number;
  error?: string;
  needsInteractiveReconnect?: boolean;
}

let activeSyncPromise: Promise<MobileSyncResult> | null = null;

export function syncMobileDriveNow(options?: {
  allowInteractiveReconnect?: boolean;
}): Promise<MobileSyncResult> {
  if (activeSyncPromise) return activeSyncPromise;
  activeSyncPromise = runMobileSync(options?.allowInteractiveReconnect ?? false).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

async function runMobileSync(allowInteractiveReconnect: boolean): Promise<MobileSyncResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      meta: loadCachedVaultMeta(),
      uploadedCount: 0,
      failedCount: 0,
      error: 'Offline — captures are safely queued and will sync automatically when you reconnect.',
    };
  }

  let token: string;
  try {
    token = await getValidMobileAccessToken(allowInteractiveReconnect);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google Drive session expired.';
    return {
      meta: loadCachedVaultMeta(),
      uploadedCount: 0,
      failedCount: 0,
      error: msg,
      needsInteractiveReconnect: !hasPersistentOAuthProxy(),
    };
  }

  let folders = loadMobileDriveTokens()?.folders;
  try {
    if (!folders) {
      folders = await ensureDriveFolders(token);
      const currentTokens = loadMobileDriveTokens();
      if (currentTokens) {
        saveMobileDriveTokens({ ...currentTokens, folders });
      }
    }
  } catch (err) {
    return {
      meta: loadCachedVaultMeta(),
      uploadedCount: 0,
      failedCount: 0,
      error: err instanceof Error ? err.message : 'Could not access Budget Tracker folder in Google Drive.',
    };
  }

  let meta = loadCachedVaultMeta();
  let topError: string | undefined;

  try {
    const remoteMeta = await downloadVaultMeta(folders, token);
    if (remoteMeta) {
      meta = remoteMeta;
      saveCachedVaultMeta(remoteMeta);
      updateCompanionPrefs((prev) => ({
        ...prev,
        pairedVaultId: prev.pairedVaultId || remoteMeta.vaultId,
        pairedDesktopName: remoteMeta.desktopLabel || prev.pairedDesktopName,
      }));
    }
  } catch (err) {
    topError = err instanceof Error ? err.message : 'Could not download latest balances.';
  }

  const allItems = await listOutboxItems();
  const pending = allItems.filter((i) => i.status === 'pending' || i.status === 'failed');
  const prefs = loadCompanionPrefs();
  const activeVaultId = prefs.pairedVaultId || meta?.vaultId;

  let uploadedCount = 0;
  let failedCount = 0;

  for (const item of pending) {
    try {
      const envelope = buildEnvelopePayload(item, activeVaultId);
      const filename = buildWireFilename(item);
      await uploadInboxJson(filename, JSON.stringify(envelope), folders.inboxId, token);
      await markOutboxItemSynced(item.id, { summary: item.previewSummary });
      uploadedCount += 1;
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Upload failed';
      await markOutboxItemFailed(item.id, reason);
      failedCount += 1;
      topError = reason;
    }
  }

  if (!topError) {
    updateCompanionPrefs({ lastSyncEpoch: Math.floor(Date.now() / 1000) });
  }

  return {
    meta,
    uploadedCount,
    failedCount,
    error: topError,
  };
}

export function computeAtmosphere(params: {
  connected: boolean;
  meta: SyncedVaultMeta | null;
  pendingCount: number;
  hasFailed: boolean;
}): AtmosphereTheme {
  if (params.hasFailed || (params.meta?.visibleTotalInBase ?? 0) < 0) {
    return 'alert';
  }
  if (!params.connected || params.pendingCount > 0) {
    return 'triage';
  }
  if ((params.meta?.visibleTotalInBase ?? 0) > 0) {
    return 'ocean';
  }
  return 'surplus';
}
