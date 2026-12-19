/**
 * Zero-backend Google Drive Sync Adapter (Drive REST v3 + Google Identity Services).
 *
 * Mirrors the exact `Budget Tracker/` folder contract used by Vault Folder Sync and
 * the native Android Companion app:
 *   - `Budget Tracker/vault/meta.json` (accounts, live balances, base currency)
 *   - `Budget Tracker/vault/budget.sqlite` (optional backup snapshot)
 *   - `Budget Tracker/inbox/` -> `processed/` or `failed/`
 *
 * Uses the non-restricted `https://www.googleapis.com/auth/drive.file` scope so
 * both the GitHub Pages web app and the Android Companion (sharing the same
 * Google Cloud Project) only access the `Budget Tracker/` folder they create.
 */
import {
  ingestCapture,
  resolveCompanionEnvelope,
  type CapturePipelineOptions,
} from './capturePipeline';
import { blobToBase64, compressReceiptImage } from './mobileOutbox';
import {
  VAULT_ROOT_FOLDER_NAME,
  PROCESSED_RETENTION_DAYS,
  classifyInboxFilename,
  getProcessedAutoCleanupEnabled,
  splitInboxTextEntries,
  type VaultInboxScanResult,
  type VaultMeta,
} from './vaultFolderSync';
import { extractEnvelopeVaultId, getOrCreateVaultId } from './pairingQr';

export const GDRIVE_SCOPE =
  'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

const CLIENT_ID_KEY = 'budgetTracker_gdriveClientId';
const SESSION_KEY = 'budgetTracker_gdriveSession';
const LAST_SYNC_KEY = 'budgetTracker_gdriveLastSyncAt';
const PROCESSED_RETENTION_MS = PROCESSED_RETENTION_DAYS * 24 * 60 * 60 * 1000;

const DEFAULT_GOOGLE_CLIENT_ID =
  '562899492527-gv0redimhmp9nd4kutacg9op4b1tg21b.apps.googleusercontent.com';

const ENV_GOOGLE_CLIENT_ID: string =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GOOGLE_CLIENT_ID) ||
  DEFAULT_GOOGLE_CLIENT_ID;

export type GoogleDriveStatus =
  | 'unconfigured'
  | 'disconnected'
  | 'needs_reconnect'
  | 'connected';

export interface GoogleDriveFolderIds {
  rootId: string;
  vaultId: string;
  inboxId: string;
  processedId: string;
  failedId: string;
}

export interface GoogleDriveSession {
  accessToken: string;
  expiresAtMs: number;
  email?: string;
  folders?: GoogleDriveFolderIds;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (resp: GisTokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => GisTokenClient;
  revoke?: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

export function getGoogleDriveClientId(): string {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(CLIENT_ID_KEY)?.trim();
    if (saved) return saved;
  }
  return ENV_GOOGLE_CLIENT_ID.trim();
}

export function setGoogleDriveClientId(clientId: string): void {
  if (typeof localStorage === 'undefined') return;
  const trimmed = clientId.trim();
  if (trimmed) {
    localStorage.setItem(CLIENT_ID_KEY, trimmed);
  } else {
    localStorage.removeItem(CLIENT_ID_KEY);
  }
}

export function loadGoogleDriveSession(): GoogleDriveSession | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoogleDriveSession>;
    if (!parsed.accessToken || typeof parsed.expiresAtMs !== 'number') return null;
    return parsed as GoogleDriveSession;
  } catch {
    return null;
  }
}

export function saveGoogleDriveSession(session: GoogleDriveSession): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore quota issues
  }
}

export function clearGoogleDriveSession(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function getLastGoogleDriveSyncAt(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(LAST_SYNC_KEY);
}

function setLastGoogleDriveSyncAt(iso: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LAST_SYNC_KEY, iso);
  } catch {
    // ignore
  }
}

export function isSessionTokenFresh(session: GoogleDriveSession | null): boolean {
  if (!session?.accessToken) return false;
  return Date.now() < session.expiresAtMs - 60_000;
}

let gisLoadPromise: Promise<void> | null = null;

function ensureGisLoaded(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Sign-In requires a browser environment'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`,
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Google Identity Services')),
        { once: true },
      );
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Could not load Google Sign-In script (check network connection).'));
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

async function fetchGoogleUserEmail(accessToken: string): Promise<string | undefined> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { email?: string };
    return data.email;
  } catch {
    return undefined;
  }
}

export async function requestGoogleDriveToken(options: {
  clientId?: string;
  interactive: boolean;
  loginHint?: string;
}): Promise<GoogleDriveSession> {
  const clientId = (options.clientId ?? getGoogleDriveClientId()).trim();
  if (!clientId) {
    throw new Error('Paste your Google Web OAuth Client ID first.');
  }

  await ensureGisLoaded();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services failed to initialize.');
  }

  const tokenResp = await new Promise<GisTokenResponse>((resolve, reject) => {
    let settled = false;
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: GDRIVE_SCOPE,
      callback: (resp) => {
        if (settled) return;
        settled = true;
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google authorization failed'));
        } else {
          resolve(resp);
        }
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        reject(new Error(err.message || err.type || 'Google Sign-In popup closed'));
      },
    });

    client.requestAccessToken({
      prompt: options.interactive ? 'consent' : '',
      ...(options.loginHint ? { hint: options.loginHint } : {}),
    });
  });

  const accessToken = tokenResp.access_token!;
  const expiresSec = Number(tokenResp.expires_in) || 3500;
  const existing = loadGoogleDriveSession();
  const email = (await fetchGoogleUserEmail(accessToken)) ?? existing?.email;

  const session: GoogleDriveSession = {
    accessToken,
    expiresAtMs: Date.now() + expiresSec * 1000,
    email,
    folders: existing?.folders,
  };
  saveGoogleDriveSession(session);
  return session;
}

export function revokeGoogleDriveSession(): void {
  const existing = loadGoogleDriveSession();
  clearGoogleDriveSession();
  if (existing?.accessToken && typeof window !== 'undefined') {
    try {
      window.google?.accounts?.oauth2?.revoke?.(existing.accessToken);
    } catch {
      // ignore
    }
  }
}

// ─── Drive REST v3 Primitives ────────────────────────────────────────

interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
}

async function driveJson<T>(
  accessToken: string,
  url: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    throw new Error('GDRIVE_UNAUTHORIZED');
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Google Drive API ${res.status}: ${body.slice(0, 180)}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function findOrCreateFolder(
  accessToken: string,
  name: string,
  parentId: string,
): Promise<string> {
  const q = [
    `name = '${escapeDriveQuery(name)}'`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    `'${escapeDriveQuery(parentId)}' in parents`,
    'trashed = false',
  ].join(' and ');

  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,createdTime)',
    orderBy: 'createdTime asc',
    pageSize: '5',
    spaces: 'drive',
  });

  const listed = await driveJson<{ files?: DriveFileMeta[] }>(
    accessToken,
    `${DRIVE_API}/files?${params.toString()}`,
  );
  if (listed.files && listed.files.length > 0) {
    return listed.files[0].id;
  }

  const created = await driveJson<{ id: string }>(accessToken, `${DRIVE_API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
  });
  return created.id;
}

export async function ensureGoogleDriveFolders(
  session: GoogleDriveSession,
): Promise<GoogleDriveFolderIds> {
  if (session.folders?.rootId && session.folders.inboxId && session.folders.vaultId) {
    try {
      const check = await driveJson<{ id: string; trashed?: boolean }>(
        session.accessToken,
        `${DRIVE_API}/files/${encodeURIComponent(session.folders.rootId)}?fields=id,trashed`,
      );
      if (check.id && !check.trashed) {
        return session.folders;
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'GDRIVE_UNAUTHORIZED') throw err;
      // Folder was deleted or inaccessible — re-resolve below
    }
  }

  const rootId = await findOrCreateFolder(session.accessToken, VAULT_ROOT_FOLDER_NAME, 'root');
  const [vaultId, inboxId, processedId, failedId] = await Promise.all([
    findOrCreateFolder(session.accessToken, 'vault', rootId),
    findOrCreateFolder(session.accessToken, 'inbox', rootId),
    findOrCreateFolder(session.accessToken, 'processed', rootId),
    findOrCreateFolder(session.accessToken, 'failed', rootId),
  ]);

  const folders: GoogleDriveFolderIds = { rootId, vaultId, inboxId, processedId, failedId };
  saveGoogleDriveSession({ ...session, folders });
  return folders;
}

async function findFileInFolder(
  accessToken: string,
  folderId: string,
  filename: string,
): Promise<string | null> {
  const q = [
    `name = '${escapeDriveQuery(filename)}'`,
    `'${escapeDriveQuery(folderId)}' in parents`,
    'trashed = false',
  ].join(' and ');
  const params = new URLSearchParams({
    q,
    fields: 'files(id,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '2',
  });
  const listed = await driveJson<{ files?: DriveFileMeta[] }>(
    accessToken,
    `${DRIVE_API}/files?${params.toString()}`,
  );
  return listed.files?.[0]?.id ?? null;
}

async function upsertDriveFile(
  accessToken: string,
  folderId: string,
  filename: string,
  mimeType: string,
  body: Blob | Uint8Array | string,
): Promise<string> {
  const existingId = await findFileInFolder(accessToken, folderId, filename);
  const uploadPayload: BodyInit =
    body instanceof Uint8Array
      ? new Blob([new Uint8Array(body)], { type: mimeType })
      : body;

  if (existingId) {
    const res = await fetch(
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(existingId)}?uploadType=media&fields=id`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': mimeType,
        },
        body: uploadPayload,
      },
    );
    if (res.status === 401) throw new Error('GDRIVE_UNAUTHORIZED');
    if (!res.ok) throw new Error(`Drive upload failed (${res.status})`);
    return existingId;
  }

  const boundary = `bt_boundary_${Date.now().toString(36)}`;
  const metadataPart = JSON.stringify({
    name: filename,
    mimeType,
    parents: [folderId],
  });
  const contentBlob =
    typeof body === 'string'
      ? new Blob([body], { type: mimeType })
      : body instanceof Uint8Array
        ? new Blob([new Uint8Array(body)], { type: mimeType })
        : body;

  const multipart = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
      metadataPart,
      `\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      contentBlob,
      `\r\n--${boundary}--`,
    ],
    { type: `multipart/related; boundary=${boundary}` },
  );

  const res = await fetch(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipart,
  });
  if (res.status === 401) throw new Error('GDRIVE_UNAUTHORIZED');
  if (!res.ok) throw new Error(`Drive create failed (${res.status})`);
  const created = (await res.json()) as { id: string };
  return created.id;
}

export async function writeGoogleDriveVaultMeta(
  session: GoogleDriveSession,
  meta: VaultMeta,
  sqliteBytes?: Uint8Array,
): Promise<string> {
  const folders = await ensureGoogleDriveFolders(session);
  await upsertDriveFile(
    session.accessToken,
    folders.vaultId,
    'meta.json',
    'application/json',
    JSON.stringify(meta, null, 2),
  );
  if (sqliteBytes && sqliteBytes.byteLength >= 16) {
    await upsertDriveFile(
      session.accessToken,
      folders.vaultId,
      'budget.sqlite',
      'application/x-sqlite3',
      sqliteBytes,
    );
  }
  setLastGoogleDriveSyncAt(meta.updatedAt);
  return meta.updatedAt;
}

async function moveDriveInboxFile(
  accessToken: string,
  fileId: string,
  originalName: string,
  fromFolderId: string,
  toFolderId: string,
  errorReason?: string,
): Promise<void> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const archivedName = `${stamp}_${originalName}`;
  const params = new URLSearchParams({
    addParents: toFolderId,
    removeParents: fromFolderId,
    fields: 'id',
  });
  await driveJson(
    accessToken,
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: archivedName }),
    },
  );
  if (errorReason) {
    await upsertDriveFile(
      accessToken,
      toFolderId,
      `${archivedName}.error.txt`,
      'text/plain',
      `Failed to import "${originalName}" at ${new Date().toISOString()}\nReason: ${errorReason}\n`,
    );
  }
}

async function pruneGoogleDriveProcessedFiles(
  accessToken: string,
  processedFolderId: string,
): Promise<number> {
  const cutoffIso = new Date(Date.now() - PROCESSED_RETENTION_MS).toISOString();
  const q = [
    `'${escapeDriveQuery(processedFolderId)}' in parents`,
    'trashed = false',
    `modifiedTime < '${cutoffIso}'`,
  ].join(' and ');
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name)',
    pageSize: '50',
  });
  const listed = await driveJson<{ files?: DriveFileMeta[] }>(
    accessToken,
    `${DRIVE_API}/files?${params.toString()}`,
  );
  let pruned = 0;
  for (const file of listed.files ?? []) {
    try {
      const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(file.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok || res.status === 404) pruned++;
    } catch {
      // ignore cleanup failures
    }
  }
  return pruned;
}

let isScanningDriveInbox = false;

export async function scanGoogleDriveInbox(
  session: GoogleDriveSession,
  pipelineOptions: CapturePipelineOptions,
): Promise<VaultInboxScanResult> {
  if (isScanningDriveInbox) {
    return {
      scannedFiles: 0,
      importedCount: 0,
      duplicateCount: 0,
      failedCount: 0,
      prunedProcessedCount: 0,
    };
  }
  isScanningDriveInbox = true;

  let scannedFiles = 0;
  let importedCount = 0;
  let duplicateCount = 0;
  let failedCount = 0;
  let prunedProcessedCount = 0;

  try {
    const folders = await ensureGoogleDriveFolders(session);
    const q = [
      `'${escapeDriveQuery(folders.inboxId)}' in parents`,
      `mimeType != 'application/vnd.google-apps.folder'`,
      'trashed = false',
    ].join(' and ');
    const params = new URLSearchParams({
      q,
      fields: 'files(id,name,mimeType,size,modifiedTime,createdTime)',
      orderBy: 'createdTime asc',
      pageSize: '100',
    });

    const listed = await driveJson<{ files?: DriveFileMeta[] }>(
      session.accessToken,
      `${DRIVE_API}/files?${params.toString()}`,
    );

    for (const fileMeta of listed.files ?? []) {
      const fileKind = classifyInboxFilename(fileMeta.name);
      if (fileKind === 'ignore') continue;

      const sizeNum = Number(fileMeta.size ?? '0');
      if (Number.isFinite(sizeNum) && sizeNum === 0 && fileMeta.size !== undefined) continue;

      scannedFiles++;
      const fileCreatedIso =
        fileMeta.createdTime || fileMeta.modifiedTime || new Date().toISOString();

      try {
        const dlRes = await fetch(
          `${DRIVE_API}/files/${encodeURIComponent(fileMeta.id)}?alt=media`,
          { headers: { Authorization: `Bearer ${session.accessToken}` } },
        );
        if (dlRes.status === 401) throw new Error('GDRIVE_UNAUTHORIZED');
        if (!dlRes.ok) throw new Error(`Download failed (${dlRes.status})`);

        if (fileKind === 'image') {
          const blob = await dlRes.blob();
          const { base64, mimeType } = await compressReceiptImage(blob);
          const res = await ingestCapture(
            {
              id: `gdrive:${fileMeta.id}`,
              channel: 'gdrive',
              kind: 'image',
              imageBase64: base64,
              imageMimeType: mimeType,
              createdAt: fileCreatedIso,
              transactionSource: 'phone',
              alwaysNeedsReview: true,
              silentToast: true,
            },
            pipelineOptions,
          );
          if (res.status === 'imported') {
            importedCount++;
            await moveDriveInboxFile(
              session.accessToken,
              fileMeta.id,
              fileMeta.name,
              folders.inboxId,
              folders.processedId,
            );
          } else if (res.status === 'duplicate') {
            duplicateCount++;
            await moveDriveInboxFile(
              session.accessToken,
              fileMeta.id,
              fileMeta.name,
              folders.inboxId,
              folders.processedId,
            );
          } else {
            failedCount++;
            await moveDriveInboxFile(
              session.accessToken,
              fileMeta.id,
              fileMeta.name,
              folders.inboxId,
              folders.failedId,
              res.reason ?? 'Could not parse receipt image',
            );
          }
          continue;
        }

        if (fileKind === 'pdf') {
          const blob = await dlRes.blob();
          const base64 = await blobToBase64(blob);
          const res = await ingestCapture(
            {
              id: `gdrive:${fileMeta.id}`,
              channel: 'gdrive',
              kind: 'file',
              fileBase64: base64,
              fileMimeType: fileMeta.mimeType || 'application/pdf',
              fileName: fileMeta.name,
              createdAt: fileCreatedIso,
              transactionSource: 'phone',
              alwaysNeedsReview: true,
              silentToast: true,
            },
            pipelineOptions,
          );
          if (res.status === 'imported') {
            importedCount++;
            await moveDriveInboxFile(
              session.accessToken,
              fileMeta.id,
              fileMeta.name,
              folders.inboxId,
              folders.processedId,
            );
          } else if (res.status === 'duplicate') {
            duplicateCount++;
            await moveDriveInboxFile(
              session.accessToken,
              fileMeta.id,
              fileMeta.name,
              folders.inboxId,
              folders.processedId,
            );
          } else {
            failedCount++;
            await moveDriveInboxFile(
              session.accessToken,
              fileMeta.id,
              fileMeta.name,
              folders.inboxId,
              folders.failedId,
              res.reason ?? 'Could not parse receipt PDF',
            );
          }
          continue;
        }

        const rawContent = await dlRes.text();
        const entries = splitInboxTextEntries(fileKind, rawContent);
        if (entries.length === 0) {
          failedCount++;
          await moveDriveInboxFile(
            session.accessToken,
            fileMeta.id,
            fileMeta.name,
            folders.inboxId,
            folders.failedId,
            'File was empty',
          );
          continue;
        }

        // Skip captures explicitly addressed to a different paired desktop vault
        const localVaultId = getOrCreateVaultId();
        if (entries.length === 1 && entries[0].kind === 'json') {
          const targetVaultId = extractEnvelopeVaultId(entries[0].rawText);
          if (targetVaultId && targetVaultId !== localVaultId) {
            continue;
          }
        }

        let fileImported = 0;
        let fileDuplicates = 0;
        let fileFailures = 0;
        const reasons: string[] = [];

        for (const entry of entries) {
          const entryId = `gdrive:${fileMeta.id}#${entry.entryIndex}`;
          const companionEnv =
            entry.kind === 'json'
              ? resolveCompanionEnvelope(entry.rawText, {
                  id: entryId,
                  channel: 'gdrive',
                  createdAt: fileCreatedIso,
                  alwaysNeedsReview: true,
                  silentToast: true,
                })
              : null;

          const res = await ingestCapture(
            companionEnv ?? {
              id: entryId,
              channel: 'gdrive',
              kind: entry.kind,
              rawText: entry.rawText,
              createdAt: fileCreatedIso,
              transactionSource: entry.kind === 'email' ? 'email' : 'phone',
              alwaysNeedsReview: true,
              silentToast: true,
            },
            pipelineOptions,
          );

          if (res.status === 'imported') {
            fileImported++;
          } else if (res.status === 'duplicate') {
            fileDuplicates++;
          } else {
            fileFailures++;
            reasons.push(`Entry #${entry.entryIndex}: ${res.reason ?? 'Unparseable'}`);
          }
        }

        importedCount += fileImported;
        duplicateCount += fileDuplicates;

        if (fileImported > 0 || fileDuplicates > 0) {
          await moveDriveInboxFile(
            session.accessToken,
            fileMeta.id,
            fileMeta.name,
            folders.inboxId,
            folders.processedId,
          );
        } else {
          failedCount += Math.max(1, fileFailures);
          await moveDriveInboxFile(
            session.accessToken,
            fileMeta.id,
            fileMeta.name,
            folders.inboxId,
            folders.failedId,
            reasons.join('; ') || 'No valid transactions found',
          );
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'GDRIVE_UNAUTHORIZED') {
          throw err;
        }
        failedCount++;
        try {
          await moveDriveInboxFile(
            session.accessToken,
            fileMeta.id,
            fileMeta.name,
            folders.inboxId,
            folders.failedId,
            err instanceof Error ? err.message : 'Unexpected ingestion error',
          );
        } catch {
          // leave file in inbox if move fails
        }
      }
    }

    if (getProcessedAutoCleanupEnabled()) {
      try {
        prunedProcessedCount = await pruneGoogleDriveProcessedFiles(
          session.accessToken,
          folders.processedId,
        );
      } catch {
        // ignore cleanup failure
      }
    }

    setLastGoogleDriveSyncAt(new Date().toISOString());
    return {
      scannedFiles,
      importedCount,
      duplicateCount,
      failedCount,
      prunedProcessedCount,
    };
  } finally {
    isScanningDriveInbox = false;
  }
}
