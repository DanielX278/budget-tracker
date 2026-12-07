import { exportDatabaseBytes, replaceDatabaseBytes, resetDatabase } from './database';
import {
  createBackupBundleFromBytes,
  parseBackupBundle,
  buildTransactionsCsv,
  triggerFileDownload,
  uint8ArrayToBase64,
  base64ToUint8Array,
  type BackupBundleV1,
} from './backup-utils';

export {
  parseBackupBundle,
  buildTransactionsCsv,
  triggerFileDownload,
  uint8ArrayToBase64,
  base64ToUint8Array,
  type BackupBundleV1,
};

export function createBackupBundle(options?: {
  includeSecrets?: boolean;
  dbBytes?: Uint8Array | null;
  storage?: Pick<Storage, 'getItem'>;
}): BackupBundleV1 {
  const bytes = options?.dbBytes !== undefined ? options.dbBytes : exportDatabaseBytes();
  return createBackupBundleFromBytes(bytes, options);
}

export async function applyBackupBundle(jsonText: string): Promise<void> {
  const { sqliteBytes, settings } = parseBackupBundle(jsonText);
  await replaceDatabaseBytes(sqliteBytes);
  if (typeof localStorage !== 'undefined') {
    for (const [key, value] of Object.entries(settings)) {
      localStorage.setItem(key, value);
    }
    localStorage.setItem('budgetTracker_onboardingComplete', 'true');
  }
}

export async function wipeAllLocalData(): Promise<void> {
  await resetDatabase();
  if (typeof localStorage !== 'undefined') {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('budgetTracker_')) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  }
}
