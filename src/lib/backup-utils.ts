import type { Account, Project, Transaction } from './types';

export interface BackupBundleV1 {
  version: 1;
  exportedAt: string;
  sqliteBase64: string;
  settings: Record<string, string>;
}

const NON_SECRET_SETTING_KEYS = [
  'budgetTracker_baseCurrency',
  'budgetTracker_currencyMode',
  'budgetTracker_keywordMap',
  'budgetTracker_projectionMonths',
  'budgetTracker_projectionDate',
  'budgetTracker_analyticsFilters_v1',
  'budgetTracker_aiModel',
  'budgetTracker_onboardingComplete',
  'budgetTracker_projectCategoriesEnabled',
  'budgetTracker_quickCalcSaved_v1',
];

const SECRET_SETTING_KEYS = [
  'budgetTracker_todoistToken',
  'budgetTracker_todoistProjectId',
  'budgetTracker_todoistInboxId',
  'budgetTracker_aiToken',
];

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Packages SQLite database bytes and localStorage preferences into a versioned JSON backup bundle.
 * API tokens are excluded by default unless `includeSecrets` is explicitly enabled.
 */
export function createBackupBundleFromBytes(
  dbBytes: Uint8Array | null,
  options?: {
    includeSecrets?: boolean;
    storage?: Pick<Storage, 'getItem'>;
  },
): BackupBundleV1 {
  if (!dbBytes) {
    throw new Error('Database is not initialized yet.');
  }

  const storage = options?.storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  const settings: Record<string, string> = {};
  const keys = options?.includeSecrets
    ? [...NON_SECRET_SETTING_KEYS, ...SECRET_SETTING_KEYS]
    : NON_SECRET_SETTING_KEYS;

  if (storage) {
    for (const key of keys) {
      const val = storage.getItem(key);
      if (val !== null) {
        settings[key] = val;
      }
    }
  }

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    sqliteBase64: uint8ArrayToBase64(dbBytes),
    settings,
  };
}

/**
 * Validates and decodes a JSON backup bundle into raw SQLite bytes and settings entries.
 */
export function parseBackupBundle(jsonText: string): { sqliteBytes: Uint8Array; settings: Record<string, string> } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file is malformed.');
  }

  const record = parsed as Record<string, unknown>;
  if (record.version !== 1) {
    throw new Error(`Unsupported backup version: ${String(record.version)}`);
  }
  if (typeof record.sqliteBase64 !== 'string' || !record.sqliteBase64.trim()) {
    throw new Error('Backup file is missing database content.');
  }

  let sqliteBytes: Uint8Array;
  try {
    sqliteBytes = base64ToUint8Array(record.sqliteBase64.trim());
  } catch {
    throw new Error('Backup database payload is corrupted.');
  }

  if (sqliteBytes.length < 16) {
    throw new Error('Backup database payload is too small or corrupted.');
  }

  const header = new TextDecoder().decode(sqliteBytes.subarray(0, 15));
  if (header !== 'SQLite format 3') {
    throw new Error('Backup payload is not a valid SQLite database.');
  }

  const settings: Record<string, string> = {};
  if (record.settings && typeof record.settings === 'object' && !Array.isArray(record.settings)) {
    for (const [k, v] of Object.entries(record.settings as Record<string, unknown>)) {
      if (k.startsWith('budgetTracker_') && typeof v === 'string') {
        settings[k] = v;
      }
    }
  }

  return { sqliteBytes, settings };
}

function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes transactions into an RFC-4180 compliant CSV string.
 */
export function buildTransactionsCsv(
  transactions: Transaction[],
  accounts: Account[],
  projects: Project[],
): string {
  const accountMap = new Map(accounts.map(a => [a.id, a.name]));
  const projectMap = new Map(projects.map(p => [p.id, p.name]));

  const headers = [
    'Date',
    'Description',
    'Type',
    'Amount',
    'Currency',
    'Category',
    'Account',
    'Project',
    'Paid',
    'Ignored',
    'Source',
  ];

  const rows = transactions
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(tx => [
      escapeCsvCell(tx.date),
      escapeCsvCell(tx.description),
      escapeCsvCell(tx.type),
      escapeCsvCell(tx.amount),
      escapeCsvCell(tx.currency),
      escapeCsvCell(tx.category ?? ''),
      escapeCsvCell(tx.accountId ? accountMap.get(tx.accountId) ?? '' : ''),
      escapeCsvCell(tx.projectId ? projectMap.get(tx.projectId) ?? '' : ''),
      escapeCsvCell(tx.paid ? 'Yes' : 'No'),
      escapeCsvCell(tx.ignored ? 'Yes' : 'No'),
      escapeCsvCell(tx.source ?? 'manual'),
    ].join(','));

  return [headers.join(','), ...rows].join('\r\n');
}

export function triggerFileDownload(filename: string, content: BlobPart, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
