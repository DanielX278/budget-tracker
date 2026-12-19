import { DEFAULT_CATEGORIES, getCategoryMeta } from './categories';
import initSqlJs, { type Database, type BindParams, type SqlJsStatic } from 'sql.js';
import { registerDefaultDedupeStore, type IngestedCaptureRow } from './capturePipeline';

// We store the SQLite database as a blob in IndexedDB
const IDB_NAME = 'budgetTrackerDB';
const IDB_STORE = 'sqliteStore';
const IDB_KEY = 'db';

let db: Database | null = null;
let sqlModule: SqlJsStatic | null = null;
const persistListeners = new Set<(bytes: Uint8Array) => void>();

export function isDBInitialized(): boolean {
  return db !== null;
}

export function onDBPersisted(listener: (bytes: Uint8Array) => void): () => void {
  persistListeners.add(listener);
  return () => {
    persistListeners.delete(listener);
  };
}

// ─── Storage persistence helpers ─────────────────────────────────────

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

export async function isStoragePersisted(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      return await navigator.storage.persisted();
    }
  } catch {
    // ignore
  }
  return false;
}

// ─── IndexedDB helpers ───────────────────────────────────────────────

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(IDB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadFromIDB(): Promise<Uint8Array | null> {
  const idb = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(IDB_KEY);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function saveToIDB(data: Uint8Array): Promise<void> {
  const idb = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(data, IDB_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// ─── Schema ──────────────────────────────────────────────────────────

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  currency TEXT NOT NULL,
  balance REAL NOT NULL DEFAULT 0,
  excludeFromProjection INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  archivedAt TEXT,
  ignored INTEGER NOT NULL DEFAULT 0,
  startDate TEXT,
  endDate TEXT,
  emergencyPercent REAL,
  budgetBaseline REAL,
  budgetBaselineCurrency TEXT,
  budgetLockedAt TEXT,
  defaultCurrency TEXT,
  skippedEstimateIds TEXT
);

CREATE TABLE IF NOT EXISTS project_items (
  id TEXT PRIMARY KEY,
  projectId TEXT NOT NULL,
  description TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'expense',
  paid INTEGER NOT NULL DEFAULT 0,
  paidDate TEXT,
  date TEXT,
  ignored INTEGER NOT NULL DEFAULT 0,
  reconciled INTEGER NOT NULL DEFAULT 0,
  linkedTransactionId TEXT,
  isEstimate INTEGER NOT NULL DEFAULT 0,
  isEmergency INTEGER NOT NULL DEFAULT 0,
  excludeFromEmergency INTEGER NOT NULL DEFAULT 0,
  closed INTEGER NOT NULL DEFAULT 0,
  parentEstimateId TEXT,
  amountFormula TEXT,
  category TEXT,
  accountId TEXT,
  originalDescription TEXT,
  FOREIGN KEY (projectId) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL,
  type TEXT NOT NULL,
  date TEXT NOT NULL,
  paid INTEGER NOT NULL DEFAULT 0,
  category TEXT,
  projectId TEXT,
  estimateBudgetId TEXT,
  ignored INTEGER NOT NULL DEFAULT 0,
  reconciled INTEGER NOT NULL DEFAULT 0,
  accountId TEXT,
  toAccountId TEXT,
  needsReview INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT,
  recurringId TEXT,
  originalDescription TEXT,
  matchAliases TEXT,
  variableAmount INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  color TEXT NOT NULL,
  icon TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recurring_transactions (
  id TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL,
  type TEXT NOT NULL,
  frequency TEXT NOT NULL,
  startDate TEXT NOT NULL,
  anchorDate TEXT,
  endDate TEXT,
  category TEXT,
  projectId TEXT,
  estimateBudgetId TEXT,
  ignored INTEGER NOT NULL DEFAULT 0,
  accountId TEXT,
  toAccountId TEXT,
  matchAliases TEXT,
  variableAmount INTEGER NOT NULL DEFAULT 0,
  isEstimate INTEGER NOT NULL DEFAULT 0,
  ignoreDuringProjectDays INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ingested_captures (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  contentHash TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL,
  date TEXT NOT NULL,
  merchantNorm TEXT NOT NULL,
  transactionId TEXT,
  ingestedAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ingested_captures_hash ON ingested_captures(contentHash);
CREATE INDEX IF NOT EXISTS idx_ingested_captures_fuzzy ON ingested_captures(date, currency, amount);
`;

// ─── Init & Migrations ───────────────────────────────────────────────

async function getSqlModule(): Promise<SqlJsStatic> {
  if (sqlModule) return sqlModule;
  const baseUrl = import.meta.env?.BASE_URL ?? '/';
  sqlModule = await initSqlJs({
    locateFile: () => `${baseUrl}sql-wasm.wasm`,
  });
  return sqlModule;
}

function runMigrationsAndDefaults(database: Database): void {
  database.run(SCHEMA);

  // Migration: add type/ignored columns if missing
  try {
    const aCols = database.exec("PRAGMA table_info(accounts)");
    const aColNames = aCols[0]?.values.map(row => row[1]) ?? [];
    if (!aColNames.includes('excludeFromProjection')) {
      database.run("ALTER TABLE accounts ADD COLUMN excludeFromProjection INTEGER NOT NULL DEFAULT 0");
    }

    const pCols = database.exec("PRAGMA table_info(project_items)");
    const pColNames = pCols[0]?.values.map(row => row[1]) ?? [];
    if (!pColNames.includes('type')) {
      database.run("ALTER TABLE project_items ADD COLUMN type TEXT NOT NULL DEFAULT 'expense'");
    }
    if (!pColNames.includes('ignored')) {
      database.run("ALTER TABLE project_items ADD COLUMN ignored INTEGER NOT NULL DEFAULT 0");
    }
    if (!pColNames.includes('paidDate')) {
      database.run("ALTER TABLE project_items ADD COLUMN paidDate TEXT");
    }
    if (!pColNames.includes('date')) {
      database.run("ALTER TABLE project_items ADD COLUMN date TEXT");
    }
    if (!pColNames.includes('reconciled')) {
      database.run("ALTER TABLE project_items ADD COLUMN reconciled INTEGER NOT NULL DEFAULT 0");
    }
    if (!pColNames.includes('linkedTransactionId')) {
      database.run("ALTER TABLE project_items ADD COLUMN linkedTransactionId TEXT");
    }
    if (!pColNames.includes('isEstimate')) {
      database.run("ALTER TABLE project_items ADD COLUMN isEstimate INTEGER NOT NULL DEFAULT 0");
    }
    if (!pColNames.includes('isEmergency')) {
      database.run("ALTER TABLE project_items ADD COLUMN isEmergency INTEGER NOT NULL DEFAULT 0");
    }
    if (!pColNames.includes('excludeFromEmergency')) {
      database.run("ALTER TABLE project_items ADD COLUMN excludeFromEmergency INTEGER NOT NULL DEFAULT 0");
    }
    if (!pColNames.includes('closed')) {
      database.run("ALTER TABLE project_items ADD COLUMN closed INTEGER NOT NULL DEFAULT 0");
    }
    if (!pColNames.includes('parentEstimateId')) {
      database.run("ALTER TABLE project_items ADD COLUMN parentEstimateId TEXT");
    }
    if (!pColNames.includes('amountFormula')) {
      database.run("ALTER TABLE project_items ADD COLUMN amountFormula TEXT");
    }
    if (!pColNames.includes('category')) {
      database.run("ALTER TABLE project_items ADD COLUMN category TEXT");
    }
    if (!pColNames.includes('accountId')) {
      database.run("ALTER TABLE project_items ADD COLUMN accountId TEXT");
    }
    if (!pColNames.includes('originalDescription')) {
      database.run("ALTER TABLE project_items ADD COLUMN originalDescription TEXT");
    }

    const projCols = database.exec("PRAGMA table_info(projects)");
    const projColNames = projCols[0]?.values.map(row => row[1]) ?? [];
    if (!projColNames.includes('archived')) {
      database.run("ALTER TABLE projects ADD COLUMN archived INTEGER NOT NULL DEFAULT 0");
    }
    if (!projColNames.includes('archivedAt')) {
      database.run("ALTER TABLE projects ADD COLUMN archivedAt TEXT");
    }
    if (!projColNames.includes('ignored')) {
      database.run("ALTER TABLE projects ADD COLUMN ignored INTEGER NOT NULL DEFAULT 0");
    }
    if (!projColNames.includes('startDate')) {
      database.run("ALTER TABLE projects ADD COLUMN startDate TEXT");
    }
    if (!projColNames.includes('endDate')) {
      database.run("ALTER TABLE projects ADD COLUMN endDate TEXT");
    }
    if (!projColNames.includes('emergencyPercent')) {
      database.run("ALTER TABLE projects ADD COLUMN emergencyPercent REAL");
    }
    if (!projColNames.includes('budgetBaseline')) {
      database.run("ALTER TABLE projects ADD COLUMN budgetBaseline REAL");
    }
    if (!projColNames.includes('budgetBaselineCurrency')) {
      database.run("ALTER TABLE projects ADD COLUMN budgetBaselineCurrency TEXT");
    }
    if (!projColNames.includes('budgetLockedAt')) {
      database.run("ALTER TABLE projects ADD COLUMN budgetLockedAt TEXT");
    }
    if (!projColNames.includes('defaultCurrency')) {
      database.run("ALTER TABLE projects ADD COLUMN defaultCurrency TEXT");
    }
    if (!projColNames.includes('skippedEstimateIds')) {
      database.run("ALTER TABLE projects ADD COLUMN skippedEstimateIds TEXT");
    }

    const tCols = database.exec("PRAGMA table_info(transactions)");
    const tColNames = tCols[0]?.values.map(row => row[1]) ?? [];
    if (!tColNames.includes('projectId')) {
      database.run("ALTER TABLE transactions ADD COLUMN projectId TEXT");
    }
    if (!tColNames.includes('estimateBudgetId')) {
      database.run("ALTER TABLE transactions ADD COLUMN estimateBudgetId TEXT");
    }
    if (!tColNames.includes('ignored')) {
      database.run("ALTER TABLE transactions ADD COLUMN ignored INTEGER NOT NULL DEFAULT 0");
    }
    if (!tColNames.includes('source')) {
      database.run("ALTER TABLE transactions ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'");
    }
    if (!tColNames.includes('reconciled')) {
      database.run("ALTER TABLE transactions ADD COLUMN reconciled INTEGER NOT NULL DEFAULT 0");
    }
    if (!tColNames.includes('accountId')) {
      database.run("ALTER TABLE transactions ADD COLUMN accountId TEXT");
    }
    if (!tColNames.includes('toAccountId')) {
      database.run("ALTER TABLE transactions ADD COLUMN toAccountId TEXT");
    }
    if (!tColNames.includes('needsReview')) {
      database.run("ALTER TABLE transactions ADD COLUMN needsReview INTEGER NOT NULL DEFAULT 0");
    }
    if (!tColNames.includes('createdAt')) {
      database.run("ALTER TABLE transactions ADD COLUMN createdAt TEXT");
    }
    if (!tColNames.includes('recurringId')) {
      database.run("ALTER TABLE transactions ADD COLUMN recurringId TEXT");
    }
    if (!tColNames.includes('originalDescription')) {
      database.run("ALTER TABLE transactions ADD COLUMN originalDescription TEXT");
    }
    if (!tColNames.includes('matchAliases')) {
      database.run("ALTER TABLE transactions ADD COLUMN matchAliases TEXT");
    }
    if (!tColNames.includes('variableAmount')) {
      database.run("ALTER TABLE transactions ADD COLUMN variableAmount INTEGER NOT NULL DEFAULT 0");
    }

    const rCols = database.exec("PRAGMA table_info(recurring_transactions)");
    const rColNames = rCols[0]?.values.map(row => row[1]) ?? [];
    if (!rColNames.includes('projectId')) {
      database.run("ALTER TABLE recurring_transactions ADD COLUMN projectId TEXT");
    }
    if (!rColNames.includes('estimateBudgetId')) {
      database.run("ALTER TABLE recurring_transactions ADD COLUMN estimateBudgetId TEXT");
    }
    if (!rColNames.includes('ignored')) {
      database.run("ALTER TABLE recurring_transactions ADD COLUMN ignored INTEGER NOT NULL DEFAULT 0");
    }
    if (!rColNames.includes('accountId')) {
      database.run("ALTER TABLE recurring_transactions ADD COLUMN accountId TEXT");
    }
    if (!rColNames.includes('toAccountId')) {
      database.run("ALTER TABLE recurring_transactions ADD COLUMN toAccountId TEXT");
    }
    if (!rColNames.includes('matchAliases')) {
      database.run("ALTER TABLE recurring_transactions ADD COLUMN matchAliases TEXT");
    }
    if (!rColNames.includes('variableAmount')) {
      database.run("ALTER TABLE recurring_transactions ADD COLUMN variableAmount INTEGER NOT NULL DEFAULT 0");
    }
    if (!rColNames.includes('isEstimate')) {
      database.run("ALTER TABLE recurring_transactions ADD COLUMN isEstimate INTEGER NOT NULL DEFAULT 0");
    }
    if (!rColNames.includes('ignoreDuringProjectDays')) {
      database.run("ALTER TABLE recurring_transactions ADD COLUMN ignoreDuringProjectDays INTEGER NOT NULL DEFAULT 0");
    }
    if (!rColNames.includes('anchorDate')) {
      database.run("ALTER TABLE recurring_transactions ADD COLUMN anchorDate TEXT");
    }

    // Backfill projectId on transactions from linked project_items if any
    try {
      database.run(`
        UPDATE transactions 
        SET projectId = (SELECT projectId FROM project_items WHERE linkedTransactionId = transactions.id LIMIT 1)
        WHERE projectId IS NULL AND id IN (SELECT linkedTransactionId FROM project_items WHERE linkedTransactionId IS NOT NULL)
      `);
    } catch { /* ignore */ }

    // One-time migration: flag existing uncategorized Todoist/mobile transactions for review
    try {
      const uvRes = database.exec("PRAGMA user_version");
      const userVersion = Number(uvRes[0]?.values[0]?.[0] ?? 0);
      if (userVersion < 1) {
        database.run(`
          UPDATE transactions
          SET needsReview = 1
          WHERE source = 'todoist' AND (category IS NULL OR TRIM(category) = '')
        `);
        database.run("PRAGMA user_version = 1");
      }
    } catch { /* ignore */ }
  } catch { /* table may not exist yet, SCHEMA handles creation */ }

  // Ensure categories table has default categories and backfilled categories from transactions
  try {
    // 1. Deduplicate any existing categories (case-insensitive)
    const allCatRows = database.exec("SELECT id, name FROM categories");
    if (allCatRows.length > 0 && allCatRows[0].values.length > 0) {
      const seen = new Map<string, { id: string; name: string }>();
      const toDeleteIds: string[] = [];
      for (const row of allCatRows[0].values) {
        const rowId = String(row[0]);
        const rowName = String(row[1]).trim();
        const lower = rowName.toLowerCase();
        if (!seen.has(lower)) {
          seen.set(lower, { id: rowId, name: rowName });
        } else {
          const canonical = seen.get(lower)!;
          toDeleteIds.push(rowId);
          database.run("UPDATE transactions SET category = ? WHERE LOWER(category) = LOWER(?)", [canonical.name, rowName]);
          database.run("UPDATE recurring_transactions SET category = ? WHERE LOWER(category) = LOWER(?)", [canonical.name, rowName]);
        }
      }
      for (const delId of toDeleteIds) {
        database.run("DELETE FROM categories WHERE id = ?", [delId]);
      }
    }

    // 2. Ensure default categories exist if not already present
    for (const cat of DEFAULT_CATEGORIES) {
      const exists = database.exec("SELECT 1 FROM categories WHERE LOWER(name) = LOWER(?)", [cat.name]);
      if (!exists.length || !exists[0].values.length) {
        database.run("INSERT OR IGNORE INTO categories (id, name, color, icon) VALUES (?, ?, ?, ?)", [
          cat.id, cat.name, cat.color, cat.icon
        ]);
      }
    }

    // 3. Backfill any custom categories from transactions and recurring_transactions
    const existingTxCats = database.exec("SELECT DISTINCT category FROM transactions WHERE category IS NOT NULL AND category != ''");
    const existingRtCats = database.exec("SELECT DISTINCT category FROM recurring_transactions WHERE category IS NOT NULL AND category != ''");
    const uniqueCats = new Set<string>();
    existingTxCats[0]?.values.forEach(v => { if (v[0]) uniqueCats.add(String(v[0]).trim()); });
    existingRtCats[0]?.values.forEach(v => { if (v[0]) uniqueCats.add(String(v[0]).trim()); });

    for (const catName of uniqueCats) {
      const exists = database.exec("SELECT 1 FROM categories WHERE LOWER(name) = LOWER(?)", [catName]);
      if (!exists.length || !exists[0].values.length) {
        const meta = getCategoryMeta(catName);
        database.run("INSERT OR IGNORE INTO categories (id, name, color, icon) VALUES (?, ?, ?, ?)", [
          generateId(), catName, meta.color, meta.icon
        ]);
      }
    }
  } catch (e) {
    console.error('Failed to init categories table:', e);
  }
}

export async function initDB(): Promise<Database> {
  if (db) return db;

  void requestPersistentStorage();

  const SQL = await getSqlModule();
  const saved = await loadFromIDB();
  db = saved ? new SQL.Database(saved) : new SQL.Database();

  runMigrationsAndDefaults(db);
  registerDefaultDedupeStore({
    hasById: hasIngestedCaptureById,
    hasByHash: hasIngestedCaptureByHash,
    listCandidates: getIngestedCapturesByDateCurrency,
    listRecent: getRecentIngestedCaptures,
    record(row: IngestedCaptureRow) {
      insertIngestedCapture(row);
      void persistDB();
    },
  });
  await persistDB();

  return db;
}

export function getDB(): Database {
  if (!db) throw new Error('Database not initialized. Call initDB() first.');
  return db;
}

export async function persistDB(): Promise<void> {
  if (!db) return;
  const data = db.export();
  await saveToIDB(data);
  for (const listener of persistListeners) {
    try {
      listener(data);
    } catch (err) {
      console.warn('onDBPersisted listener failed:', err);
    }
  }
}

export function exportDatabaseBytes(): Uint8Array | null {
  if (!db) return null;
  return db.export();
}

export async function replaceDatabaseBytes(bytes: Uint8Array): Promise<void> {
  const SQL = await getSqlModule();
  const candidate = new SQL.Database(bytes);
  try {
    runMigrationsAndDefaults(candidate);
  } catch (err) {
    candidate.close();
    throw err;
  }
  db?.close();
  db = candidate;
  await persistDB();
}

export async function resetDatabase(): Promise<void> {
  const SQL = await getSqlModule();
  const fresh = new SQL.Database();
  runMigrationsAndDefaults(fresh);
  db?.close();
  db = fresh;
  await persistDB();
}

export async function reloadDatabaseFromIDB(): Promise<void> {
  const SQL = await getSqlModule();
  const saved = await loadFromIDB();
  if (!saved) return;
  const reloaded = new SQL.Database(saved);
  runMigrationsAndDefaults(reloaded);
  db?.close();
  db = reloaded;
}

// ─── Generic helpers ─────────────────────────────────────────────────

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).substring(2, 11);
}

export function queryAll<T>(sql: string, params?: BindParams): T[] {
  const d = getDB();
  const stmt = d.prepare(sql);
  if (params) stmt.bind(params);
  const results: T[] = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject() as T);
  }
  stmt.free();
  return results;
}

export function runSQL(sql: string, params?: BindParams): void {
  const d = getDB();
  if (params && typeof params === 'object' && !Array.isArray(params)) {
    // Map undefined to null to prevent sql.js errors
    const safeParams: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(params)) {
      safeParams[k] = v === undefined ? null : v;
    }
    d.run(sql, safeParams as BindParams);
  } else {
    d.run(sql, params);
  }
}

// ─── Typed CRUD for each entity ──────────────────────────────────────

// -- Accounts --

interface AccountRow {
  id: string;
  name: string;
  currency: string;
  balance: number;
  excludeFromProjection?: number; // 0 or 1
}

export function getAllAccounts(): AccountRow[] {
  return queryAll<AccountRow>('SELECT * FROM accounts');
}

export function insertAccount(a: AccountRow): void {
  runSQL('INSERT INTO accounts (id, name, currency, balance, excludeFromProjection) VALUES (:id, :name, :currency, :balance, :excludeFromProjection)', {
    ':id': a.id, ':name': a.name, ':currency': a.currency, ':balance': a.balance, ':excludeFromProjection': a.excludeFromProjection ?? 0,
  });
}

export function updateAccountRow(a: AccountRow): void {
  runSQL('UPDATE accounts SET name = :name, currency = :currency, balance = :balance, excludeFromProjection = :excludeFromProjection WHERE id = :id', {
    ':id': a.id, ':name': a.name, ':currency': a.currency, ':balance': a.balance, ':excludeFromProjection': a.excludeFromProjection ?? 0,
  });
}

export function deleteAccountRow(id: string): void {
  runSQL('DELETE FROM accounts WHERE id = :id', { ':id': id });
}

// -- Projects --

interface ProjectRow {
  id: string;
  name: string;
  archived: number;
  archivedAt?: string | null;
  ignored?: number;
  startDate?: string | null;
  endDate?: string | null;
  emergencyPercent?: number | null;
  budgetBaseline?: number | null;
  budgetBaselineCurrency?: string | null;
  budgetLockedAt?: string | null;
  defaultCurrency?: string | null;
  skippedEstimateIds?: string | null;
}

export function getAllProjects(): ProjectRow[] {
  return queryAll<ProjectRow>('SELECT * FROM projects');
}

function ensureColumn(database: Database, table: string, column: string, definition: string): void {
  const cols = database.exec(`PRAGMA table_info(${table})`);
  const names = cols[0]?.values.map(row => row[1]) ?? [];
  if (!names.includes(column)) {
    database.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function insertProject(p: ProjectRow): void {
  ensureColumn(getDB(), 'projects', 'skippedEstimateIds', 'TEXT');
  runSQL(
    'INSERT INTO projects (id, name, archived, archivedAt, ignored, startDate, endDate, emergencyPercent, budgetBaseline, budgetBaselineCurrency, budgetLockedAt, defaultCurrency, skippedEstimateIds) VALUES (:id, :name, :archived, :archivedAt, :ignored, :startDate, :endDate, :emergencyPercent, :budgetBaseline, :budgetBaselineCurrency, :budgetLockedAt, :defaultCurrency, :skippedEstimateIds)',
    {
      ':id': p.id, ':name': p.name, ':archived': p.archived, ':archivedAt': p.archivedAt ?? null, ':ignored': p.ignored ?? 0,
      ':startDate': p.startDate ?? null, ':endDate': p.endDate ?? null,
      ':emergencyPercent': p.emergencyPercent ?? null,
      ':budgetBaseline': p.budgetBaseline ?? null,
      ':budgetBaselineCurrency': p.budgetBaselineCurrency ?? null,
      ':budgetLockedAt': p.budgetLockedAt ?? null,
      ':defaultCurrency': p.defaultCurrency ?? null,
      ':skippedEstimateIds': p.skippedEstimateIds ?? null,
    },
  );
}

export function updateProjectRow(p: ProjectRow): void {
  ensureColumn(getDB(), 'projects', 'skippedEstimateIds', 'TEXT');
  runSQL(
    'UPDATE projects SET name = :name, archived = :archived, archivedAt = :archivedAt, ignored = :ignored, startDate = :startDate, endDate = :endDate, emergencyPercent = :emergencyPercent, budgetBaseline = :budgetBaseline, budgetBaselineCurrency = :budgetBaselineCurrency, budgetLockedAt = :budgetLockedAt, defaultCurrency = :defaultCurrency, skippedEstimateIds = :skippedEstimateIds WHERE id = :id',
    {
      ':id': p.id, ':name': p.name, ':archived': p.archived, ':archivedAt': p.archivedAt ?? null, ':ignored': p.ignored ?? 0,
      ':startDate': p.startDate ?? null, ':endDate': p.endDate ?? null,
      ':emergencyPercent': p.emergencyPercent ?? null,
      ':budgetBaseline': p.budgetBaseline ?? null,
      ':budgetBaselineCurrency': p.budgetBaselineCurrency ?? null,
      ':budgetLockedAt': p.budgetLockedAt ?? null,
      ':defaultCurrency': p.defaultCurrency ?? null,
      ':skippedEstimateIds': p.skippedEstimateIds ?? null,
    },
  );
}

export function deleteProjectRow(id: string): void {
  runSQL('DELETE FROM project_items WHERE projectId = :id', { ':id': id });
  runSQL('DELETE FROM projects WHERE id = :id', { ':id': id });
}

// -- Project Items --

interface ProjectItemRow {
  id: string;
  projectId: string;
  description: string;
  amount: number;
  currency: string;
  type: string;
  paid: number; // 0 or 1
  paidDate: string | null;
  date: string | null;
  ignored: number; // 0 or 1
  reconciled: number; // 0 or 1
  linkedTransactionId: string | null;
  isEstimate?: number; // 0 or 1
  isEmergency?: number; // 0 or 1
  excludeFromEmergency?: number; // 0 or 1
  closed?: number; // 0 or 1
  parentEstimateId?: string | null;
  amountFormula?: string | null;
  category?: string | null;
  accountId?: string | null;
  originalDescription?: string | null;
}

export function getAllProjectItems(): ProjectItemRow[] {
  return queryAll<ProjectItemRow>('SELECT * FROM project_items');
}

export function insertProjectItem(pi: ProjectItemRow): void {
  runSQL(
    'INSERT INTO project_items (id, projectId, description, amount, currency, type, paid, paidDate, date, ignored, reconciled, linkedTransactionId, isEstimate, isEmergency, excludeFromEmergency, closed, parentEstimateId, amountFormula, category, accountId, originalDescription) VALUES (:id, :projectId, :description, :amount, :currency, :type, :paid, :paidDate, :date, :ignored, :reconciled, :linkedTransactionId, :isEstimate, :isEmergency, :excludeFromEmergency, :closed, :parentEstimateId, :amountFormula, :category, :accountId, :originalDescription)',
    {
      ':id': pi.id, ':projectId': pi.projectId, ':description': pi.description, ':amount': pi.amount,
      ':currency': pi.currency, ':type': pi.type, ':paid': pi.paid, ':paidDate': pi.paidDate,
      ':date': pi.date, ':ignored': pi.ignored, ':reconciled': pi.reconciled,
      ':linkedTransactionId': pi.linkedTransactionId,
      ':isEstimate': pi.isEstimate ?? 0,
      ':isEmergency': pi.isEmergency ?? 0,
      ':excludeFromEmergency': pi.excludeFromEmergency ?? 0,
      ':closed': pi.closed ?? 0,
      ':parentEstimateId': pi.parentEstimateId ?? null,
      ':amountFormula': pi.amountFormula ?? null,
      ':category': pi.category ?? null,
      ':accountId': pi.accountId ?? null,
      ':originalDescription': pi.originalDescription ?? null,
    },
  );
}

export function updateProjectItemRow(pi: ProjectItemRow): void {
  runSQL(
    'UPDATE project_items SET projectId = :projectId, description = :description, amount = :amount, currency = :currency, type = :type, paid = :paid, paidDate = :paidDate, date = :date, ignored = :ignored, reconciled = :reconciled, linkedTransactionId = :linkedTransactionId, isEstimate = :isEstimate, isEmergency = :isEmergency, excludeFromEmergency = :excludeFromEmergency, closed = :closed, parentEstimateId = :parentEstimateId, amountFormula = :amountFormula, category = :category, accountId = :accountId, originalDescription = :originalDescription WHERE id = :id',
    {
      ':id': pi.id, ':projectId': pi.projectId, ':description': pi.description, ':amount': pi.amount,
      ':currency': pi.currency, ':type': pi.type, ':paid': pi.paid, ':paidDate': pi.paidDate,
      ':date': pi.date, ':ignored': pi.ignored, ':reconciled': pi.reconciled,
      ':linkedTransactionId': pi.linkedTransactionId,
      ':isEstimate': pi.isEstimate ?? 0,
      ':isEmergency': pi.isEmergency ?? 0,
      ':excludeFromEmergency': pi.excludeFromEmergency ?? 0,
      ':closed': pi.closed ?? 0,
      ':parentEstimateId': pi.parentEstimateId ?? null,
      ':amountFormula': pi.amountFormula ?? null,
      ':category': pi.category ?? null,
      ':accountId': pi.accountId ?? null,
      ':originalDescription': pi.originalDescription ?? null,
    },
  );
}

export function deleteProjectItemRow(id: string): void {
  runSQL('DELETE FROM project_items WHERE id = :id', { ':id': id });
}

// -- Transactions --

interface TransactionRow {
  id: string;
  description: string;
  amount: number;
  currency: string;
  type: string;
  date: string;
  paid: number; // 0 or 1
  category: string | null;
  projectId: string | null;
  estimateBudgetId?: string | null;
  ignored: number; // 0 or 1
  source: string;
  reconciled: number; // 0 or 1
  accountId: string | null;
  toAccountId?: string | null;
  needsReview?: number; // 0 or 1
  createdAt?: string | null;
  recurringId?: string | null;
  originalDescription?: string | null;
  matchAliases?: string | null; // JSON array of strings
  variableAmount?: number; // 0 or 1
}

export function getAllTransactions(): TransactionRow[] {
  return queryAll<TransactionRow>('SELECT * FROM transactions');
}

export function insertTransaction(t: TransactionRow): void {
  ensureColumn(getDB(), 'transactions', 'matchAliases', 'TEXT');
  ensureColumn(getDB(), 'transactions', 'variableAmount', 'INTEGER NOT NULL DEFAULT 0');
  runSQL(
    'INSERT INTO transactions (id, description, amount, currency, type, date, paid, category, projectId, estimateBudgetId, ignored, source, reconciled, accountId, toAccountId, needsReview, createdAt, recurringId, originalDescription, matchAliases, variableAmount) VALUES (:id, :description, :amount, :currency, :type, :date, :paid, :category, :projectId, :estimateBudgetId, :ignored, :source, :reconciled, :accountId, :toAccountId, :needsReview, :createdAt, :recurringId, :originalDescription, :matchAliases, :variableAmount)',
    { ':id': t.id, ':description': t.description, ':amount': t.amount, ':currency': t.currency, ':type': t.type, ':date': t.date, ':paid': t.paid, ':category': t.category, ':projectId': t.projectId, ':estimateBudgetId': t.estimateBudgetId ?? null, ':ignored': t.ignored, ':source': t.source, ':reconciled': t.reconciled, ':accountId': t.accountId, ':toAccountId': t.toAccountId ?? null, ':needsReview': t.needsReview ?? 0, ':createdAt': t.createdAt ?? null, ':recurringId': t.recurringId ?? null, ':originalDescription': t.originalDescription ?? null, ':matchAliases': t.matchAliases ?? null, ':variableAmount': t.variableAmount ?? 0 },
  );
}

export function updateTransactionRow(t: TransactionRow): void {
  ensureColumn(getDB(), 'transactions', 'matchAliases', 'TEXT');
  ensureColumn(getDB(), 'transactions', 'variableAmount', 'INTEGER NOT NULL DEFAULT 0');
  runSQL(
    'UPDATE transactions SET description = :description, amount = :amount, currency = :currency, type = :type, date = :date, paid = :paid, category = :category, projectId = :projectId, estimateBudgetId = :estimateBudgetId, ignored = :ignored, source = :source, reconciled = :reconciled, accountId = :accountId, toAccountId = :toAccountId, needsReview = :needsReview, createdAt = :createdAt, recurringId = :recurringId, originalDescription = :originalDescription, matchAliases = :matchAliases, variableAmount = :variableAmount WHERE id = :id',
    { ':id': t.id, ':description': t.description, ':amount': t.amount, ':currency': t.currency, ':type': t.type, ':date': t.date, ':paid': t.paid, ':category': t.category, ':projectId': t.projectId, ':estimateBudgetId': t.estimateBudgetId ?? null, ':ignored': t.ignored, ':source': t.source, ':reconciled': t.reconciled, ':accountId': t.accountId, ':toAccountId': t.toAccountId ?? null, ':needsReview': t.needsReview ?? 0, ':createdAt': t.createdAt ?? null, ':recurringId': t.recurringId ?? null, ':originalDescription': t.originalDescription ?? null, ':matchAliases': t.matchAliases ?? null, ':variableAmount': t.variableAmount ?? 0 },
  );
}

export function deleteTransactionRow(id: string): void {
  runSQL('DELETE FROM transactions WHERE id = :id', { ':id': id });
  runSQL('DELETE FROM ingested_captures WHERE transactionId = :id', { ':id': id });
}

// -- Recurring Transactions --

interface RecurringTransactionRow {
  id: string;
  description: string;
  amount: number;
  currency: string;
  type: string;
  frequency: string;
  startDate: string;
  anchorDate?: string | null;
  endDate: string | null;
  category: string | null;
  projectId: string | null;
  estimateBudgetId?: string | null;
  ignored: number; // 0 or 1
  accountId: string | null;
  toAccountId?: string | null;
  matchAliases?: string | null; // JSON array of strings
  variableAmount?: number; // 0 or 1
  isEstimate?: number; // 0 or 1
  ignoreDuringProjectDays?: number; // 0 or 1
}

export function getAllRecurringTransactions(): RecurringTransactionRow[] {
  return queryAll<RecurringTransactionRow>('SELECT * FROM recurring_transactions');
}

export function insertRecurringTransaction(rt: RecurringTransactionRow): void {
  runSQL(
    'INSERT INTO recurring_transactions (id, description, amount, currency, type, frequency, startDate, anchorDate, endDate, category, projectId, estimateBudgetId, ignored, accountId, toAccountId, matchAliases, variableAmount, isEstimate, ignoreDuringProjectDays) VALUES (:id, :description, :amount, :currency, :type, :frequency, :startDate, :anchorDate, :endDate, :category, :projectId, :estimateBudgetId, :ignored, :accountId, :toAccountId, :matchAliases, :variableAmount, :isEstimate, :ignoreDuringProjectDays)',
    { ':id': rt.id, ':description': rt.description, ':amount': rt.amount, ':currency': rt.currency, ':type': rt.type, ':frequency': rt.frequency, ':startDate': rt.startDate, ':anchorDate': rt.anchorDate ?? null, ':endDate': rt.endDate, ':category': rt.category, ':projectId': rt.projectId, ':estimateBudgetId': rt.estimateBudgetId ?? null, ':ignored': rt.ignored, ':accountId': rt.accountId, ':toAccountId': rt.toAccountId ?? null, ':matchAliases': rt.matchAliases ?? null, ':variableAmount': rt.variableAmount ?? 0, ':isEstimate': rt.isEstimate ?? 0, ':ignoreDuringProjectDays': rt.ignoreDuringProjectDays ?? 0 },
  );
}

export function updateRecurringTransactionRow(rt: RecurringTransactionRow): void {
  runSQL(
    'UPDATE recurring_transactions SET description = :description, amount = :amount, currency = :currency, type = :type, frequency = :frequency, startDate = :startDate, anchorDate = :anchorDate, endDate = :endDate, category = :category, projectId = :projectId, estimateBudgetId = :estimateBudgetId, ignored = :ignored, accountId = :accountId, toAccountId = :toAccountId, matchAliases = :matchAliases, variableAmount = :variableAmount, isEstimate = :isEstimate, ignoreDuringProjectDays = :ignoreDuringProjectDays WHERE id = :id',
    { ':id': rt.id, ':description': rt.description, ':amount': rt.amount, ':currency': rt.currency, ':type': rt.type, ':frequency': rt.frequency, ':startDate': rt.startDate, ':anchorDate': rt.anchorDate ?? null, ':endDate': rt.endDate, ':category': rt.category, ':projectId': rt.projectId, ':estimateBudgetId': rt.estimateBudgetId ?? null, ':ignored': rt.ignored, ':accountId': rt.accountId, ':toAccountId': rt.toAccountId ?? null, ':matchAliases': rt.matchAliases ?? null, ':variableAmount': rt.variableAmount ?? 0, ':isEstimate': rt.isEstimate ?? 0, ':ignoreDuringProjectDays': rt.ignoreDuringProjectDays ?? 0 },
  );
}

export function deleteRecurringTransactionRow(id: string): void {
  runSQL('UPDATE transactions SET recurringId = NULL WHERE recurringId = :id', { ':id': id });
  runSQL('DELETE FROM recurring_transactions WHERE id = :id', { ':id': id });
}


// -- Categories --

export interface CategoryRow {
  id: string;
  name: string;
  color: string;
  icon: string;
}

export function getAllCategories(): CategoryRow[] {
  return queryAll<CategoryRow>('SELECT * FROM categories ORDER BY name COLLATE NOCASE ASC');
}

export function insertCategory(c: CategoryRow): void {
  runSQL('INSERT INTO categories (id, name, color, icon) VALUES (:id, :name, :color, :icon)', {
    ':id': c.id, ':name': c.name, ':color': c.color, ':icon': c.icon,
  });
}

export function updateCategoryRow(c: CategoryRow): void {
  runSQL('UPDATE categories SET name = :name, color = :color, icon = :icon WHERE id = :id', {
    ':id': c.id, ':name': c.name, ':color': c.color, ':icon': c.icon,
  });
}

export function deleteCategoryRow(id: string): void {
  runSQL('DELETE FROM categories WHERE id = :id', { ':id': id });
}

export function renameCategoryInTransactions(oldName: string, newName: string): void {
  runSQL('UPDATE transactions SET category = :newName WHERE LOWER(category) = LOWER(:oldName)', {
    ':oldName': oldName, ':newName': newName,
  });
  runSQL('UPDATE recurring_transactions SET category = :newName WHERE LOWER(category) = LOWER(:oldName)', {
    ':oldName': oldName, ':newName': newName,
  });
  runSQL('UPDATE project_items SET category = :newName WHERE LOWER(category) = LOWER(:oldName)', {
    ':oldName': oldName, ':newName': newName,
  });
}

export function clearCategoryInTransactions(categoryName: string): void {
  runSQL('UPDATE transactions SET category = NULL WHERE LOWER(category) = LOWER(:name)', {
    ':name': categoryName,
  });
  runSQL('UPDATE recurring_transactions SET category = NULL WHERE LOWER(category) = LOWER(:name)', {
    ':name': categoryName,
  });
  runSQL('UPDATE project_items SET category = NULL WHERE LOWER(category) = LOWER(:name)', {
    ':name': categoryName,
  });
}

// -- Ingested Captures (Cross-source idempotency & deduplication) --

export type { IngestedCaptureRow };

export function hasIngestedCaptureById(id: string): boolean {
  if (!db) return false;
  const rows = queryAll<{ id: string }>('SELECT id FROM ingested_captures WHERE id = :id LIMIT 1', { ':id': id });
  return rows.length > 0;
}

export function hasIngestedCaptureByHash(contentHash: string): boolean {
  if (!db) return false;
  const rows = queryAll<{ id: string }>(
    'SELECT id FROM ingested_captures WHERE contentHash = :hash LIMIT 1',
    { ':hash': contentHash },
  );
  return rows.length > 0;
}

export function getIngestedCapturesByDateCurrency(date: string, currency: string): IngestedCaptureRow[] {
  if (!db) return [];
  return queryAll<IngestedCaptureRow>(
    'SELECT * FROM ingested_captures WHERE date = :date AND currency = :currency',
    { ':date': date, ':currency': currency },
  );
}

export function getRecentIngestedCaptures(limit = 200): IngestedCaptureRow[] {
  if (!db) return [];
  return queryAll<IngestedCaptureRow>(
    'SELECT * FROM ingested_captures ORDER BY ingestedAt DESC LIMIT :limit',
    { ':limit': limit },
  );
}

export function insertIngestedCapture(row: IngestedCaptureRow): void {
  if (!db) return;
  runSQL(
    'INSERT OR REPLACE INTO ingested_captures (id, source, contentHash, amount, currency, date, merchantNorm, transactionId, ingestedAt) VALUES (:id, :source, :contentHash, :amount, :currency, :date, :merchantNorm, :transactionId, :ingestedAt)',
    {
      ':id': row.id,
      ':source': row.source,
      ':contentHash': row.contentHash,
      ':amount': row.amount,
      ':currency': row.currency,
      ':date': row.date,
      ':merchantNorm': row.merchantNorm,
      ':transactionId': row.transactionId ?? null,
      ':ingestedAt': row.ingestedAt,
    },
  );
}
