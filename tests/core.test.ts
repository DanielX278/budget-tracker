import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPairingQrUrl,
  parsePairingQrUrl,
  extractEnvelopeVaultId,
} from '../src/lib/pairingQr.ts';
import {
  evaluateMathExpression,
  isMathOperation,
  normalizeMathExpression,
  formatMathFormulaDisplay,
  sortTransactionsDesc,
  sortTransactionsAsc,
  sortProjectItemsDesc,
  sortProjectItemsAsc,
  formatDisplayDate,
} from '../src/lib/utils.ts';
import {
  computeQuickCalc,
  computeMultiTreeQuickCalc,
  parseQuickCalcExpr,
  parseSmartQuickCalcInput,
  createBlankQuickCalcRows,
  createSampleQuickCalcRows,
  createSampleQuickCalcTrees,
  duplicateQuickCalcTree,
  createInitialQuickCalcState,
  hasInMemoryQuickCalcContent,
  QUICK_CALC_SAVED_STORAGE_KEY,
  generateRandomQuickCalcName,
  cloneQuickCalcStateWithFreshIds,
  cloneQuickCalcTreeWithFreshIds,
  loadSavedQuickCalcLibrary,
  saveQuickCalcComputation,
  saveQuickCalcFlow,
  deleteSavedQuickCalcComputation,
  deleteSavedQuickCalcFlow,
} from '../src/lib/quick-calc.ts';
import { convertCurrency, getBaseCurrency, getReferenceCurrency, setBaseCurrency } from '../src/lib/currency-service.ts';
import {
  getProjectRecurringSummary,
  getRecurringGroupedProjectItemIds,
} from '../src/lib/project-recurring.ts';
import { parseTaskPayload, parseEmailReceipt } from '../src/lib/notificationParser.ts';
import { autoImportLocalReceipt, autoImportPhoneCapture } from '../src/lib/receiptAutoImport.ts';
import {
  isCaptureBeforeReconciliation,
  resolveLatestReconciliationAt,
} from '../src/lib/pairingStorage.ts';
import { fetchTodoistInbox } from '../src/lib/todoistInboxSync.ts';
import { buildTransactionsCsv, createBackupBundleFromBytes, parseBackupBundle } from '../src/lib/backup-utils.ts';
import {
  buildAndroidMacroPayloadTemplate,
  buildMacroDroidTemplateJson,
  buildAndroidEmailMacroDroidTemplateJson,
  buildIosEmailShortcutPayloadTemplate,
  buildIosFolderApplePayTemplate,
  buildIosFolderScreenTemplate,
  buildIosFolderSiriTemplate,
  buildIosScreenTodoistPayloadTemplate,
  buildAndroidFolderMacroDroidTemplateJson,
  buildAndroidFolderEmailMacroDroidTemplateJson,
  buildAndroidFolderScreenMacroDroidTemplateJson,
  buildAndroidTodoistScreenMacroDroidTemplateJson,
} from '../src/lib/mobileSyncSetup.ts';
import {
  computeCaptureContentHash,
  createInMemoryDedupeStore,
  ingestCapture,
  normalizeMerchantKey,
  resolveCompanionEnvelope,
} from '../src/lib/capturePipeline.ts';
import {
  buildVaultMeta,
  classifyInboxFilename,
  parseArchivedTimestampMs,
  pruneExpiredProcessedFiles,
  splitInboxTextEntries,
  type FsDirectoryHandle,
  type FsFileHandle,
} from '../src/lib/vaultFolderSync.ts';
import { hasBuiltInAiToken } from '../src/lib/categorizer.ts';
import {
  parseEmlContent,
  extractImportPayloadFromUrl,
  buildReceiptBookmarklet,
} from '../src/lib/receiptImport.ts';
import {
  buildCapturePairingUrl,
  buildDesktopMetadata,
  buildPairingUrl,
  parsePairingFragment,
} from '../src/lib/phoneSync.ts';
import { parseVisionJsonResponse } from '../src/lib/receiptVision.ts';
import { parseOcrReceiptText } from '../src/lib/receiptOcr.ts';
import type { Account, Project, ProjectItem, RecurringTransaction, Transaction } from '../src/lib/types.ts';
import {
  getEffectiveCashflowType,
  isNeutralTransfer,
  isLinkedToVisibleAccount,
  isUnlinkedSourceToVisibleDest,
  formatTransferAccounts,
  formatInvestmentAccounts,
} from '../src/lib/transfer-utils.ts';
import {
  isDateWithinProject,
  isProjectActiveOnDate,
  findBestProjectSuggestion,
  findProjectSuggestionsForTransaction,
  findBestProjectItemMatch,
} from '../src/lib/project-matcher.ts';
import {
  findMatchingRecurringRule,
  findRetroactiveMatches,
  countUnfulfilledRecurringOccurrences,
  getUnfulfilledRecurringOccurrences,
  getNextRecurringOccurrence,
  getEstimateDailyRate,
  getEstimateMonthlyEquivalent,
  getProjectionDays,
  getActiveProjectDayIntervals,
  countProjectDaysInRange,
  getProjectionProjectDays,
} from '../src/lib/recurring-matcher.ts';
import {
  findBestFutureMatch,
  findBestRecurringOccurrenceMatch,
  findMatchingFutureTransactions,
  buildMergedTransaction,
  isOverdueUnpaidTransaction,
  findOverdueUnpaidTransactionIds,
} from '../src/lib/future-matcher.ts';
import {
  buildSandboxDataset,
  evaluateMatchPipeline,
} from '../src/lib/match-simulator.ts';
import { buildAnalyticsFilters } from '../src/lib/analytics/types.ts';
import {
  fitVariableExpenseForecast,
  isLikelyRecurringExpense,
  type MonthlyExpenseInput,
} from '../src/lib/analytics/forecast.ts';
import { computeProjectNettingFactors } from '../src/lib/analytics/projectNetting.ts';
import {
  getEstimateBudgetCalculations,
  getProjectEmergencyAmount,
  getProjectUnpaidSummary,
} from '../src/lib/estimate-utils.ts';

test('evaluateMathExpression evaluates arithmetic safely without eval', () => {
  assert.equal(evaluateMathExpression('100 + 50'), 150);
  assert.equal(evaluateMathExpression('10 + 5 * 2'), 20);
  assert.equal(evaluateMathExpression('(10 + 5) * 2'), 30);
  assert.equal(evaluateMathExpression('12,50 + 2.50'), 15);
  assert.equal(evaluateMathExpression('-5 + 12'), 7);
  assert.ok(Number.isNaN(evaluateMathExpression('10 / 0')));
  assert.ok(Number.isNaN(evaluateMathExpression('((1+2)')));
  assert.ok(Number.isNaN(evaluateMathExpression('alert(1)')));
  assert.ok(Number.isNaN(evaluateMathExpression('')));
});

test('isMathOperation, normalizeMathExpression, and formatMathFormulaDisplay handle estimate formulas', () => {
  assert.equal(isMathOperation('10 * 2 * 5'), true);
  assert.equal(isMathOperation('10*2*5'), true);
  assert.equal(isMathOperation('(10 + 5) / 3'), true);
  assert.equal(isMathOperation('-5 + 12'), true);
  assert.equal(isMathOperation('100'), false);
  assert.equal(isMathOperation('100.50'), false);
  assert.equal(isMathOperation('-50'), false);
  assert.equal(isMathOperation('10 / 0'), false);
  assert.equal(isMathOperation(''), false);

  assert.equal(normalizeMathExpression('10*2*5'), '10 * 2 * 5');
  assert.equal(normalizeMathExpression('10  *  2  *  5'), '10 * 2 * 5');
  assert.equal(normalizeMathExpression('(10+5)*2'), '(10 + 5) * 2');
  assert.equal(normalizeMathExpression('-5+20'), '-5 + 20');
  assert.equal(normalizeMathExpression('10,5*2'), '10.5 * 2');

  assert.equal(formatMathFormulaDisplay('10 * 2 * 5'), '10 × 2 × 5');
  assert.equal(formatMathFormulaDisplay('(10 + 5) / 3'), '(10 + 5) ÷ 3');
});

test('parseTaskPayload handles iOS Shortcut JSON and generic account matching', () => {
  const accounts: Account[] = [
    { id: 'acc-1', name: 'UBS Main', currency: 'CHF', balance: 1000 },
    { id: 'acc-2', name: 'Revolut Travel', currency: 'EUR', balance: 500 },
  ];

  const ios = parseTaskPayload(
    '{"amount": "14.50 EUR", "merchant": "Esselunga", "card": "Revolut", "date": "2026-11-26"}',
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(ios);
  assert.equal(ios.format, 'ios_json');
  assert.equal(ios.amount, 14.5);
  assert.equal(ios.currency, 'EUR');
  assert.equal(ios.description, 'Esselunga');
  assert.equal(ios.type, 'expense');
  assert.equal(ios.matchedAccount?.id, 'acc-2');
  assert.equal(ios.date, '2026-11-26');
});

test('parseTaskPayload handles Android Google Wallet & banking notifications', () => {
  const accounts: Account[] = [
    { id: 'acc-1', name: 'N26 Personal', currency: 'EUR', balance: 800 },
    { id: 'acc-2', name: 'Chase Sapphire', currency: 'USD', balance: 1200 },
    { id: 'acc-3', name: 'Revolut', currency: 'EUR', balance: 300 },
  ];

  const wallet = parseTaskPayload(
    JSON.stringify({
      source_os: 'android',
      app: 'Google Wallet',
      title: 'Coop Pronto',
      notification: 'Paid CHF 12.40 with Mastercard •••• 1234',
    }),
    { defaultCurrency: 'EUR', accounts },
  );
  assert.ok(wallet);
  assert.equal(wallet.format, 'android_json');
  assert.equal(wallet.amount, 12.4);
  assert.equal(wallet.currency, 'CHF');
  assert.equal(wallet.description, 'Coop Pronto');
  assert.equal(wallet.type, 'expense');

  // Revolut notification containing BOTH transaction amount and trailing balance
  const revolut = parseTaskPayload(
    JSON.stringify({
      source_os: 'android',
      app: 'Revolut',
      title: 'Paid €14,50 at Esselunga',
      notification: 'Your balance is now €412,30',
    }),
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(revolut);
  assert.equal(revolut.amount, 14.5);
  assert.equal(revolut.currency, 'EUR');
  assert.equal(revolut.description, 'Esselunga');
  assert.equal(revolut.matchedAccount?.id, 'acc-3');

  // Incoming revenue notification
  const incoming = parseTaskPayload(
    JSON.stringify({
      source_os: 'android',
      app: 'N26',
      title: 'Money received',
      notification: 'You received 150.00 EUR from Alex',
    }),
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(incoming);
  assert.equal(incoming.type, 'revenue');
  assert.equal(incoming.amount, 150);
  assert.equal(incoming.currency, 'EUR');
  assert.equal(incoming.matchedAccount?.id, 'acc-1');

  // Shorthand with explicit currency
  const shorthand = parseTaskPayload('exp 9.90 USD Spotify', { defaultCurrency: 'EUR', accounts });
  assert.ok(shorthand);
  assert.equal(shorthand.format, 'shorthand');
  assert.equal(shorthand.amount, 9.9);
  assert.equal(shorthand.currency, 'USD');
  assert.equal(shorthand.description, 'Spotify');
});

test('currency-service converts across arbitrary base currencies', () => {
  const eurToEur = convertCurrency(100, 'EUR', 'EUR');
  assert.equal(eurToEur, 100);

  const eurToUsd = convertCurrency(100, 'EUR', 'USD');
  assert.ok(eurToUsd > 100);

  assert.equal(getBaseCurrency(), 'CHF');
  assert.equal(getReferenceCurrency('CHF'), 'EUR');
  assert.equal(getReferenceCurrency('EUR'), 'USD');
  setBaseCurrency('USD'); // no-op in Node without localStorage, should not throw
});

test('backup bundle round-trip and CSV export', () => {
  // Minimal valid SQLite3 file header ("SQLite format 3\0" + padding)
  const fakeSqlite = new Uint8Array(32);
  const headerBytes = new TextEncoder().encode('SQLite format 3\0');
  fakeSqlite.set(headerBytes, 0);

  const mockStore = new Map<string, string>([
    ['budgetTracker_baseCurrency', 'EUR'],
    ['budgetTracker_todoistToken', 'secret-token-123'],
  ]);
  const storageMock = {
    getItem: (k: string) => mockStore.get(k) ?? null,
  };

  const safeBundle = createBackupBundleFromBytes(fakeSqlite, {
    includeSecrets: false,
    storage: storageMock,
  });
  assert.equal(safeBundle.settings.budgetTracker_baseCurrency, 'EUR');
  assert.equal(safeBundle.settings.budgetTracker_todoistToken, undefined);

  const fullBundle = createBackupBundleFromBytes(fakeSqlite, {
    includeSecrets: true,
    storage: storageMock,
  });
  assert.equal(fullBundle.settings.budgetTracker_todoistToken, 'secret-token-123');

  const parsed = parseBackupBundle(JSON.stringify(fullBundle));
  assert.deepEqual(parsed.sqliteBytes, fakeSqlite);
  assert.equal(parsed.settings.budgetTracker_baseCurrency, 'EUR');

  const accounts: Account[] = [{ id: 'a1', name: 'Revolut, Main', currency: 'EUR', balance: 100 }];
  const projects: Project[] = [{ id: 'p1', name: 'Trip' }];
  const txs: Transaction[] = [
    {
      id: 't1',
      description: 'Coffee "Special"',
      amount: 4.5,
      currency: 'EUR',
      type: 'expense',
      date: '2026-11-26',
      paid: true,
      category: 'Dining',
      accountId: 'a1',
      projectId: 'p1',
      source: 'todoist',
    },
  ];
  const csv = buildTransactionsCsv(txs, accounts, projects);
  assert.ok(csv.includes('"Coffee ""Special"""'));
  assert.ok(csv.includes('"Revolut, Main"'));
});

test('mobileSyncSetup generates valid MacroDroid JSON templates', () => {
  const payload = JSON.parse(buildAndroidMacroPayloadTemplate('12345'));
  assert.equal(payload.project_id, '12345');
  assert.ok(payload.content.includes('android'));

  const macro = JSON.parse(buildMacroDroidTemplateJson('tok', 'proj'));
  assert.equal(macro.macroExportVersion, 1);
  assert.equal(macro.macro.m_actionList[0].requestConfig.requestType, 1);
  assert.equal(macro.macro.m_actionList[0].requestConfig.headerParams[0].paramValue, 'Bearer tok');

  const emailMacro = JSON.parse(buildAndroidEmailMacroDroidTemplateJson('tok', 'proj'));
  assert.equal(emailMacro.macro.m_actionList[0].requestConfig.requestType, 1);
  const emailMacroBody = JSON.parse(emailMacro.macro.m_actionList[0].requestConfig.contentBodyText) as {
    project_id: string;
    content: string;
  };
  assert.equal(emailMacroBody.project_id, 'proj');
  assert.ok(emailMacroBody.content.includes('"source":"email"'));

  const iosEmail = JSON.parse(buildIosEmailShortcutPayloadTemplate('proj'));
  assert.equal(iosEmail.project_id, 'proj');
  assert.ok(iosEmail.content.includes('"source": "email"'));

  const iosScreenFolder = JSON.parse(buildIosFolderScreenTemplate());
  assert.equal(iosScreenFolder.source, 'screen');
  assert.equal(iosScreenFolder.source_os, 'ios');
  assert.equal(iosScreenFolder.body, '[Text from Image]');

  const iosScreenTodoist = JSON.parse(buildIosScreenTodoistPayloadTemplate('proj'));
  assert.equal(iosScreenTodoist.project_id, 'proj');
  assert.equal(iosScreenTodoist.content, '[Text from Image]');
});

test('ingestCapture parses iOS screen-scraped JSON and raw OCR text from inbox/', async () => {
  const accounts: Account[] = [{ id: 'acc-1', name: 'Revolut', currency: 'EUR', balance: 500 }];
  const added: Array<Omit<Transaction, 'id'>> = [];

  const jsonRes = await ingestCapture(
    {
      id: 'folder:screen-1.json#0',
      channel: 'folder',
      kind: 'json',
      rawText: JSON.stringify({
        source: 'screen',
        source_os: 'ios',
        body: 'Lufthansa Booking Confirmation\nFlight LH1185 ZRH -> FRA\nTotal paid: EUR 189.40\nPaid with Revolut',
        date: '2026-12-08',
      }),
      silentToast: true,
    },
    {
      addTransaction: (tx) => {
        added.push(tx);
        return `tx-${added.length}`;
      },
      accounts,
      defaultCurrency: 'EUR',
      dedupeStore: createInMemoryDedupeStore(),
    },
  );
  assert.equal(jsonRes.status, 'imported');
  assert.equal(added[0]?.amount, 189.4);
  assert.equal(added[0]?.currency, 'EUR');

  const txtRes = await ingestCapture(
    {
      id: 'folder:Text.txt#0',
      channel: 'folder',
      kind: 'text',
      rawText: 'EasyJet\nBooking reference K8L2M9\nTotal paid: CHF 94.50',
      silentToast: true,
    },
    {
      addTransaction: (tx) => {
        added.push(tx);
        return `tx-${added.length}`;
      },
      accounts,
      defaultCurrency: 'CHF',
      dedupeStore: createInMemoryDedupeStore(),
    },
  );
  assert.equal(txtRes.status, 'imported');
  assert.equal(added[1]?.amount, 94.5);
  assert.equal(added[1]?.currency, 'CHF');
});

test('parseEmailReceipt extracts total (not subtotal/order id), merchant, date, and filters promos', () => {
  const accounts: Account[] = [
    { id: 'acc-1', name: 'Revolut', currency: 'EUR', balance: 500 },
    { id: 'acc-2', name: 'UBS Main', currency: 'CHF', balance: 1000 },
  ];

  // Multi-line receipt with Order ID, Subtotal, Tax, and Total
  const uber = parseTaskPayload(
    JSON.stringify({
      source: 'email',
      from: '"Uber Receipts" <noreply@uber.com>',
      subject: 'Your Thursday evening trip with Uber',
      body: 'Order #984210\nSubtotal: €12.00\nBooking fee: €2.50\nTotal: €14.50\nPaid with Revolut',
      date: '2026-11-26',
    }),
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(uber);
  assert.equal(uber.format, 'email_json');
  assert.equal(uber.amount, 14.5);
  assert.equal(uber.currency, 'EUR');
  assert.equal(uber.description, 'Uber');
  assert.equal(uber.matchedAccount?.id, 'acc-1');
  assert.equal(uber.date, '2026-11-26');

  // Promotional decoy should be ignored when requireReceiptKeyword is true
  const promo = parseTaskPayload(
    JSON.stringify({
      source: 'email',
      from: 'Deals <promo@shop.com>',
      subject: 'Save up to $20 off your next order!',
      body: 'Use promo code SAVE20 at checkout for $20 off your next order.',
    }),
    { defaultCurrency: 'USD', accounts },
  );
  assert.equal(promo, null);

  // Raw .eml file with HTML body
  const emlRaw = [
    'From: "Figma Billing" <billing@figma.com>',
    'Subject: Your invoice from Figma',
    'Date: Thu, 26 Nov 2026 10:15:00 +0000',
    '',
    '<html><body><p>Subtotal: $12.00</p><p><strong>Amount Paid: $15.00</strong></p></body></html>',
  ].join('\n');
  const emlParts = parseEmlContent(emlRaw);
  assert.equal(emlParts.subject, 'Your invoice from Figma');

  const parsedEml = parseEmailReceipt(
    { body: emlRaw, requireReceiptKeyword: false },
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(parsedEml);
  assert.equal(parsedEml.amount, 15);
  assert.equal(parsedEml.currency, 'USD');
  assert.equal(parsedEml.description, 'Figma');
  assert.equal(parsedEml.date, '2026-11-26');
});

test('receiptImport extracts #import= hash, PWA share_target params, and builds bookmarklet', () => {
  const hashPayload = extractImportPayloadFromUrl({
    hash: `#import=${encodeURIComponent('{"source":"email","subject":"Receipt from Spotify","body":"Total: €10.99"}')}`,
    search: '',
  });
  assert.ok(hashPayload);
  assert.equal(hashPayload.source, 'hash');
  assert.ok(hashPayload.rawText.includes('Spotify'));

  const sharePayload = extractImportPayloadFromUrl({
    hash: '',
    search: '?share_title=Amazon+Order&share_text=Grand+Total%3A+CHF+49.90',
  });
  assert.ok(sharePayload);
  assert.equal(sharePayload.source, 'share_target');
  assert.ok(sharePayload.rawText.includes('49.90'));

  const bookmarklet = buildReceiptBookmarklet('https://example.github.io/budget-tracker/');
  assert.ok(bookmarklet.startsWith('javascript:'));
  assert.ok(bookmarklet.includes('#import='));
});

test('sortTransactionsDesc puts newest same-day transactions on top using createdAt and reverse insertion order', () => {
  const items = [
    { id: 'legacy-1', date: '2026-11-27' },
    { id: 'legacy-2', date: '2026-11-27' },
    { id: 'morning', date: '2026-11-27', createdAt: '2026-11-27T09:00:00.000Z' },
    { id: 'afternoon', date: '2026-11-27', createdAt: '2026-11-27T14:30:00.000Z' },
    { id: 'yesterday', date: '2026-11-26', createdAt: '2026-11-26T22:00:00.000Z' },
    { id: 'tomorrow', date: '2026-11-28', createdAt: '2026-11-28T08:00:00.000Z' },
  ];

  const sorted = sortTransactionsDesc(items);
  assert.deepEqual(
    sorted.map(t => t.id),
    ['tomorrow', 'afternoon', 'morning', 'legacy-2', 'legacy-1', 'yesterday'],
  );

  assert.equal(formatDisplayDate('2026-11-27'), '27/11/2026');
  assert.equal(formatDisplayDate('2026-01-05T14:30:00Z'), '05/01/2026');
  assert.equal(formatDisplayDate(''), '');
});

test('parseEmailReceipt and parseTaskPayload preserve timestamps only when time is present', () => {
  const accounts: Account[] = [];

  const withTime = parseEmailReceipt(
    {
      from: '"Figma Billing" <billing@figma.com>',
      subject: 'Your invoice from Figma',
      date: 'Thu, 26 Nov 2026 10:15:00 +0000',
      body: 'Amount Paid: $15.00',
      requireReceiptKeyword: false,
    },
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(withTime);
  assert.equal(withTime.date, '2026-11-26');
  assert.equal(withTime.timestamp, '2026-11-26T10:15:00.000Z');

  const dateOnly = parseTaskPayload(
    '{"amount": "12.00 CHF", "merchant": "Coffee", "date": "2026-11-26"}',
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(dateOnly);
  assert.equal(dateOnly.date, '2026-11-26');
  assert.equal(dateOnly.timestamp, undefined);
});

test('manual and Todoist-automated email receipts set needsReview=true and preserve timestamps', async () => {
  const added: Omit<Transaction, 'id'>[] = [];
  const accounts: Account[] = [];

  // 1. Manual local email receipt import
  await autoImportLocalReceipt(
    'From: "Uber Receipts" <noreply@uber.com>\nSubject: Receipt from Uber\nDate: Fri, 27 Nov 2026 11:20:00 +0000\n\nTotal: €18.50',
    {
      addTransaction: (tx) => added.push(tx),
      accounts,
      updateAccount: () => {},
      defaultCurrency: 'EUR',
    },
  );
  assert.equal(added.length, 1);
  assert.equal(added[0].source, 'email');
  assert.equal(added[0].needsReview, true);
  assert.equal(added[0].createdAt, '2026-11-27T11:20:00.000Z');

  // 2. Todoist sync with an automated email receipt + categorized & uncategorized regular tasks at different hours
  const originalFetch = globalThis.fetch;
  const todoistTasks = [
    {
      id: 'task-1',
      content: 'exp 4.50 EUR Morning Coffee',
      added_at: '2026-11-27T08:15:00Z',
    },
    {
      id: 'task-2',
      content: 'exp 14.00 EUR Coop Groceries',
      added_at: '2026-11-27T12:45:00Z',
    },
    {
      id: 'task-3',
      content: JSON.stringify({
        source: 'email',
        from: '"Stripe" <receipts@stripe.com>',
        subject: 'Your receipt from Notion',
        body: 'Total paid: $10.00',
      }),
      added_at: '2026-11-27T15:10:00Z',
    },
  ];

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('/tasks?project_id=')) {
      return new Response(JSON.stringify(todoistTasks), { status: 200 });
    }
    return new Response(null, { status: 204 });
  }) as typeof fetch;

  try {
    const synced: Omit<Transaction, 'id'>[] = [];
    await fetchTodoistInbox(
      (tx) => synced.push(tx),
      accounts,
      () => {},
      false,
      'fake-token',
      'fake-proj',
      undefined,
      undefined,
      [],
      'EUR',
    );

    assert.equal(synced.length, 3);
    const coffee = synced.find(t => t.description === 'Morning Coffee');
    const coop = synced.find(t => t.description === 'Coop Groceries');
    const emailTx = synced.find(t => t.source === 'email');

    assert.ok(coffee && coop && emailTx);
    assert.equal(coffee.category, undefined);
    assert.equal(coffee.needsReview, true);
    assert.equal(coop.category, 'Groceries');
    assert.equal(coop.needsReview, false);
    assert.equal(emailTx.needsReview, true);
    assert.equal(coffee.createdAt, '2026-11-27T08:15:00.000Z');
    assert.equal(coop.createdAt, '2026-11-27T12:45:00.000Z');
    assert.equal(emailTx.createdAt, '2026-11-27T15:10:00.000Z');

    const ordered = sortTransactionsDesc(synced);
    assert.deepEqual(
      ordered.map(t => t.description),
      [emailTx.description, 'Coop Groceries', 'Morning Coffee'],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('buildAnalyticsFilters defaults forecast horizon and custom end date from Dashboard projection', () => {
  // 1. Fresh state inherits Dashboard projectionMonths (including 1mo) with no custom end date
  const fresh = buildAnalyticsFilters(null, { projectionMonths: 1, projectionDate: null });
  assert.equal(fresh.projectionMonths, 1);
  assert.equal(fresh.customTo, null);
  assert.equal(fresh.preset, '6M');

  // 2. Dashboard projection overrides any legacy persisted forecast fields while keeping other analytics preferences
  const withStored = buildAnalyticsFilters(
    {
      preset: '1Y',
      customFrom: '2026-01-01',
      customTo: '2026-09-01',
      granularity: 'weekly',
      breakdownMode: 'category',
      projectionMonths: 3,
      include: {
        expense: true,
        revenue: false,
        investment: true,
        projects: true,
        recurring: true,
        ignored: true,
      },
    },
    { projectionMonths: 12, projectionDate: null },
  );
  assert.equal(withStored.preset, '1Y');
  assert.equal(withStored.customFrom, '2026-01-01');
  assert.equal(withStored.granularity, 'weekly');
  assert.equal(withStored.breakdownMode, 'category');
  assert.equal(withStored.include.revenue, false);
  assert.equal(withStored.include.ignored, true);
  assert.equal(withStored.projectionMonths, 12);
  assert.equal(withStored.customTo, null);

  // 3. Dashboard custom projectionDate becomes the default custom forecast end date
  const withCustomDate = buildAnalyticsFilters(
    { preset: '3M', granularity: 'daily' },
    { projectionMonths: 6, projectionDate: '2027-06-15' },
  );
  assert.equal(withCustomDate.preset, '3M');
  assert.equal(withCustomDate.granularity, 'daily');
  assert.equal(withCustomDate.projectionMonths, 6);
  assert.equal(withCustomDate.customTo, '2027-06-15');
  assert.equal(withCustomDate.netProjects, true);
  assert.equal(withCustomDate.forecastMode, 'smart');

  // 4. Persisted netProjects / forecastMode overrides are preserved (including legacy smartForecast migration)
  const withTogglesOff = buildAnalyticsFilters(
    { netProjects: false, forecastMode: 'estimate' },
    { projectionMonths: 6, projectionDate: null },
  );
  assert.equal(withTogglesOff.netProjects, false);
  assert.equal(withTogglesOff.forecastMode, 'estimate');

  const withLegacySmartOff = buildAnalyticsFilters(
    { smartForecast: false } as unknown as Parameters<typeof buildAnalyticsFilters>[0],
    { projectionMonths: 6, projectionDate: null },
  );
  assert.equal(withLegacySmartOff.forecastMode, 'off');
});

test('spending estimates compute daily rates and never generate occurrences or match transactions', () => {
  assert.equal(getEstimateDailyRate(300, 'monthly'), 10);
  assert.ok(Math.abs(getEstimateDailyRate(70, 'weekly') - 10) < 1e-9);
  assert.equal(getEstimateDailyRate(15, 'daily'), 15);
  assert.equal(getEstimateMonthlyEquivalent(300, 'monthly'), 300);
  assert.equal(getEstimateMonthlyEquivalent(10, 'daily'), 300);

  const days = getProjectionDays('2026-07-01', 6, new Date(2026, 5, 1));
  assert.equal(days, 30);

  const vitaEstimate: RecurringTransaction = {
    id: 'est-vita',
    description: 'Vita',
    amount: 60,
    currency: 'CHF',
    type: 'expense',
    frequency: 'weekly',
    startDate: '2026-01-01',
    isEstimate: true,
  };

  assert.deepEqual(
    getUnfulfilledRecurringOccurrences(vitaEstimate, [], new Date(2026, 0, 1), new Date(2026, 5, 1)),
    [],
  );
  assert.equal(
    countUnfulfilledRecurringOccurrences(vitaEstimate, [], '2026-07-01', 6, new Date(2026, 5, 1)),
    0,
  );
  assert.equal(
    findMatchingRecurringRule(
      { description: 'Vita', amount: 60, currency: 'CHF', type: 'expense' },
      [vitaEstimate],
    ),
    null,
  );
});

test('computeProjectNettingFactors cancels overlapping project revenues and expenses', () => {
  const totals = new Map([
    ['full-reimb', { revenue: 100, expense: 100 }],
    ['partial-reimb', { revenue: 100, expense: 150 }],
    ['net-profit', { revenue: 200, expense: 80 }],
    ['expense-only', { revenue: 0, expense: 120 }],
  ]);

  const factors = computeProjectNettingFactors(totals);

  // Fully reimbursed: both revenue & expense scale to 0
  assert.equal(factors.get('full-reimb')?.cancelled, 100);
  assert.equal(factors.get('full-reimb')?.revenueScale, 0);
  assert.equal(factors.get('full-reimb')?.expenseScale, 0);

  // Partially reimbursed: 100 cancelled, 50/150 expense remains, 0 revenue remains
  assert.equal(factors.get('partial-reimb')?.cancelled, 100);
  assert.equal(factors.get('partial-reimb')?.revenueScale, 0);
  assert.ok(Math.abs((factors.get('partial-reimb')?.expenseScale ?? 0) - 1 / 3) < 1e-9);

  // Net-positive project: 80 cancelled, 0 expense remains, 120/200 = 0.6 revenue remains
  assert.equal(factors.get('net-profit')?.cancelled, 80);
  assert.equal(factors.get('net-profit')?.expenseScale, 0);
  assert.ok(Math.abs((factors.get('net-profit')?.revenueScale ?? 0) - 0.6) < 1e-9);

  // Single-sided project: no cancellation
  assert.equal(factors.get('expense-only')?.cancelled, 0);
  assert.equal(factors.get('expense-only')?.expenseScale, 1);
});

test('fitVariableExpenseForecast dampens outliers, captures seasonality, and produces bounded bands', () => {
  // 1. Outlier resilience: steady ~500/mo with one 5000 spike should still forecast near 500
  const spikyHistory: MonthlyExpenseInput[] = [
    { monthKey: '2026-01', monthIndex: 0, amount: 490, byCategory: { Food: 350, Transport: 140 } },
    { monthKey: '2026-02', monthIndex: 1, amount: 510, byCategory: { Food: 360, Transport: 150 } },
    { monthKey: '2026-03', monthIndex: 2, amount: 5000, byCategory: { Food: 400, Shopping: 4600 } },
    { monthKey: '2026-04', monthIndex: 3, amount: 505, byCategory: { Food: 355, Transport: 150 } },
    { monthKey: '2026-05', monthIndex: 4, amount: 495, byCategory: { Food: 345, Transport: 150 } },
    { monthKey: '2026-06', monthIndex: 5, amount: 500, byCategory: { Food: 350, Transport: 150 } },
  ];
  const spikyFit = fitVariableExpenseForecast(spikyHistory);
  assert.equal(spikyFit.hasModel, true);
  const nextMonth = spikyFit.forMonth(6, 1);
  assert.ok(nextMonth.expected > 420 && nextMonth.expected < 650, `Expected near 500, got ${nextMonth.expected}`);

  // Category shares sum to 1
  const shareSum = Object.values(spikyFit.categoryShares).reduce((s, x) => s + x, 0);
  assert.ok(Math.abs(shareSum - 1) < 1e-6);

  // Bands grow monotonically with horizon
  const band1 = spikyFit.cumulativeBalanceBand(1);
  const band6 = spikyFit.cumulativeBalanceBand(6);
  assert.ok(band6.downside > band1.downside);
  assert.ok(band6.upside >= band1.upside);

  // 2. Shrinkage seasonality over 24 months with high December spending
  const seasonalHistory: MonthlyExpenseInput[] = [];
  for (let i = 0; i < 24; i++) {
    const year = 2024 + Math.floor(i / 12);
    const m = i % 12;
    const isDec = m === 11;
    seasonalHistory.push({
      monthKey: `${year}-${String(m + 1).padStart(2, '0')}`,
      monthIndex: m,
      amount: isDec ? 1200 : 600,
      byCategory: { Food: isDec ? 1200 : 600 },
    });
  }
  const seasonalFit = fitVariableExpenseForecast(seasonalHistory);
  const decPred = seasonalFit.forMonth(11, 12).expected;
  const mayPred = seasonalFit.forMonth(4, 5).expected;
  assert.ok(decPred > mayPred * 1.15, `Expected Dec (${decPred}) > May (${mayPred})`);

  // 3. Recurring deduplication helper
  const recurring = [{ description: 'Apartment Rent', amount: 1800, currency: 'CHF' }];
  assert.equal(
    isLikelyRecurringExpense({ description: 'apartment rent', amount: 1800, currency: 'CHF' }, recurring),
    true,
  );
  assert.equal(
    isLikelyRecurringExpense({ description: 'Migros Groceries', amount: 65, currency: 'CHF' }, recurring),
    false,
  );
});

test('findMatchingRecurringRule matches aliases with ±10% amount tolerance and variableAmount toggle', () => {
  const rules: RecurringTransaction[] = [
    {
      id: 'rt-train',
      description: 'Train subscription',
      amount: 100,
      currency: 'CHF',
      type: 'expense',
      frequency: 'monthly',
      startDate: '2026-01-01',
      matchAliases: ['SBB', 'SBB CFF FFS'],
      variableAmount: false,
    },
    {
      id: 'rt-phone',
      description: 'Mobile plan',
      amount: 45,
      currency: 'CHF',
      type: 'expense',
      frequency: 'monthly',
      startDate: '2026-01-01',
      matchAliases: ['Swisscom'],
      variableAmount: true,
    },
  ];

  // Exact alias + exact amount -> matches Train subscription
  const matchedTrain = findMatchingRecurringRule(
    { description: 'SBB', amount: 100, currency: 'CHF', type: 'expense' },
    rules,
  );
  assert.equal(matchedTrain?.id, 'rt-train');

  // Alias within ±10% -> matches Train subscription
  const matchedSlightlyDiff = findMatchingRecurringRule(
    { description: 'SBB CFF FFS', amount: 105, currency: 'CHF', type: 'expense' },
    rules,
  );
  assert.equal(matchedSlightlyDiff?.id, 'rt-train');

  // Occasional small SBB ticket (CHF 14) -> does NOT match CHF 100 subscription
  const smallTicket = findMatchingRecurringRule(
    { description: 'SBB', amount: 14, currency: 'CHF', type: 'expense' },
    rules,
  );
  assert.equal(smallTicket, null);

  // Variable amount rule (Swisscom) -> matches even when amount differs substantially
  const matchedPhone = findMatchingRecurringRule(
    { description: 'Swisscom AG', amount: 72, currency: 'CHF', type: 'expense' },
    rules,
  );
  assert.equal(matchedPhone?.id, 'rt-phone');

  // Wrong type (revenue vs expense) -> does NOT match
  const wrongType = findMatchingRecurringRule(
    { description: 'SBB', amount: 100, currency: 'CHF', type: 'revenue' },
    rules,
  );
  assert.equal(wrongType, null);
});

test('countUnfulfilledRecurringOccurrences skips cycles already paid by linked transactions', () => {
  const rt: RecurringTransaction = {
    id: 'rt-train',
    description: 'Train subscription',
    amount: 100,
    currency: 'CHF',
    type: 'expense',
    frequency: 'monthly',
    startDate: '2026-01-01',
  };

  // Reference date: 2026-03-01, target: 2026-05-31 -> normally 3 occurrences (Mar 1, Apr 1, May 1)
  const refNow = new Date(2026, 2, 1); // Mar 1, 2026
  assert.equal(
    countUnfulfilledRecurringOccurrences(rt, [], '2026-05-31', 6, refNow),
    3,
  );

  // Same-day scraped payment on Mar 1 -> cancels Mar 1, leaving 2 (Apr 1, May 1)
  assert.equal(
    countUnfulfilledRecurringOccurrences(
      rt,
      [{ recurringId: 'rt-train', paid: true, ignored: false, date: '2026-03-01' }],
      '2026-05-31',
      6,
      refNow,
    ),
    2,
  );

  // Early scraped payment on Feb 27 (within ±7 days of Mar 1) -> still cancels Mar 1, leaving 2!
  assert.equal(
    countUnfulfilledRecurringOccurrences(
      rt,
      [{ recurringId: 'rt-train', paid: true, ignored: false, date: '2026-02-27' }],
      '2026-05-31',
      6,
      refNow,
    ),
    2,
  );

  // Unpaid linked transaction does NOT cancel the projected occurrence
  assert.equal(
    countUnfulfilledRecurringOccurrences(
      rt,
      [{ recurringId: 'rt-train', paid: false, ignored: false, date: '2026-03-01' }],
      '2026-05-31',
      6,
      refNow,
    ),
    3,
  );

  // Range helper also skips fulfilled past occurrence
  const unfulfilledPast = getUnfulfilledRecurringOccurrences(
    rt,
    [{ recurringId: 'rt-train', paid: true, ignored: false, date: '2026-02-02' }],
    new Date(2026, 0, 1),
    new Date(2026, 2, 15),
  );
  assert.equal(unfulfilledPast.length, 2); // Jan 1 and Mar 1 remain; Feb 1 was fulfilled by Feb 2 payment
});

test('findRetroactiveMatches finds unlinked matching past transactions and ignores already-linked or small ones', () => {
  const txs: Transaction[] = [
    { id: 't1', description: 'SBB', amount: 100, currency: 'CHF', type: 'expense', date: '2026-01-01', paid: true },
    { id: 't2', description: 'SBB CFF', amount: 102, currency: 'CHF', type: 'expense', date: '2026-02-01', paid: true },
    { id: 't3', description: 'SBB', amount: 14, currency: 'CHF', type: 'expense', date: '2026-02-10', paid: true },
    { id: 't4', description: 'SBB', amount: 100, currency: 'CHF', type: 'expense', date: '2026-03-01', paid: true, recurringId: 'other-rt' },
    { id: 't5', description: 'SBB', amount: 100, currency: 'CHF', type: 'expense', date: '2026-04-01', paid: true },
  ];

  const matches = findRetroactiveMatches(
    { type: 'expense', amount: 100, currency: 'CHF', patterns: ['Train subscription', 'SBB'] },
    txs,
    { excludeTxId: 't5', onlyPaid: true },
  );

  assert.deepEqual(matches.map(m => m.id), ['t1', 't2']);
});

test('autoImportLocalReceipt auto-matches recurring rule, renames, preserves originalDescription, and keeps needsReview', async () => {
  const added: Array<Omit<Transaction, 'id'>> = [];
  const rules: RecurringTransaction[] = [
    {
      id: 'rt-sbb',
      description: 'Train subscription',
      amount: 100,
      currency: 'CHF',
      type: 'expense',
      frequency: 'monthly',
      startDate: '2026-01-01',
      category: 'Transport',
      matchAliases: ['SBB'],
    },
  ];

  await autoImportLocalReceipt(
    JSON.stringify({
      source: 'email',
      from: 'SBB <noreply@sbb.ch>',
      subject: 'Your SBB receipt',
      body: 'Thank you for your payment to SBB. Total: CHF 100.00',
      date: '2026-03-01',
    }),
    {
      addTransaction: (tx) => added.push(tx),
      accounts: [],
      updateAccount: () => {},
      defaultCurrency: 'CHF',
      recurringTransactions: rules,
    },
  );

  assert.equal(added.length, 1);
  assert.equal(added[0].description, 'Train subscription');
  assert.equal(added[0].originalDescription, 'SBB');
  assert.equal(added[0].recurringId, 'rt-sbb');
  assert.equal(added[0].category, 'Transport');
  assert.equal(added[0].needsReview, true);
});

test('findBestFutureMatch matches unpaid (future or recently passed) transactions and never matches already-paid transactions', () => {
  const existing: Transaction[] = [
    {
      id: 'fut-pizza',
      description: 'pizza',
      amount: 31,
      currency: 'CHF',
      type: 'expense',
      date: '2026-12-01',
      paid: false,
      category: 'Dining',
    },
    {
      id: 'past-unpaid-pizza',
      description: 'pizza',
      amount: 31,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-27', // 3 days ago, still unpaid
      paid: false,
      category: 'Dining',
    },
    {
      id: 'paid-recent',
      description: 'pizza',
      amount: 31,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-29',
      paid: true,
      category: 'Dining',
    },
    {
      id: 'paid-future',
      description: 'pizza',
      amount: 31,
      currency: 'CHF',
      type: 'expense',
      date: '2026-12-02',
      paid: true,
      category: 'Dining',
    },
  ];

  const allMatches = findMatchingFutureTransactions(
    {
      id: 'inc-1',
      description: 'Trattoria Da Mario',
      amount: 31,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-30',
      category: 'Other',
    },
    existing,
  );

  // Only unpaid transactions match (closest date first); all paid transactions are excluded
  assert.deepEqual(allMatches.map(m => m.transaction.id), ['fut-pizza', 'past-unpaid-pizza']);
  assert.equal(allMatches[0].matchKind, 'planned');
  assert.ok(allMatches[0].reasons.includes('exact-price'));
  assert.equal(allMatches[0].dayDiff, 1);

  // Already-paid future-dated transaction is also never auto-matched
  const paidFutureMatch = findBestFutureMatch(
    {
      id: 'inc-2',
      description: 'Hotel Booking',
      amount: 200,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-30',
    },
    [
      {
        id: 'fut-paid-hotel',
        description: 'Weekend trip hotel',
        amount: 200,
        currency: 'CHF',
        type: 'expense',
        date: '2026-12-10',
        paid: true,
        category: 'Travel',
      },
    ],
  );
  assert.equal(paidFutureMatch, null);
});

test('findBestRecurringOccurrenceMatch matches unfulfilled recurring occurrences due soon or recently passed and skips fulfilled cycles', () => {
  const rules: RecurringTransaction[] = [
    {
      id: 'rt-gym',
      description: 'Gym Membership',
      amount: 89,
      currency: 'CHF',
      type: 'expense',
      frequency: 'monthly',
      startDate: '2026-01-01',
      category: 'Health',
    },
    {
      id: 'rt-internet',
      description: 'Fiber Internet',
      amount: 65,
      currency: 'CHF',
      type: 'expense',
      frequency: 'monthly',
      startDate: '2026-01-15',
      category: 'Utilities',
    },
  ];

  // Unfulfilled Dec 1 occurrence matches a Nov 29 scraped expense by exact price despite unknown merchant name
  const matchSoon = findBestRecurringOccurrenceMatch(
    {
      description: 'POS FITNESS AG ZURICH',
      amount: 89,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-29',
    },
    rules,
    [],
  );
  assert.ok(matchSoon);
  assert.equal(matchSoon.recurring.id, 'rt-gym');
  assert.equal(matchSoon.occurrenceDate, '2026-12-01');
  assert.ok(matchSoon.reasons.includes('exact-price'));

  // Once Dec 1 cycle is fulfilled by a linked paid transaction, it no longer suggests rt-gym
  const alreadyFulfilled = findBestRecurringOccurrenceMatch(
    {
      description: 'POS FITNESS AG ZURICH',
      amount: 89,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-29',
    },
    rules,
    [
      {
        id: 'tx-gym-dec',
        description: 'Gym Membership',
        amount: 89,
        currency: 'CHF',
        type: 'expense',
        date: '2026-12-01',
        paid: true,
        recurringId: 'rt-gym',
      },
    ],
  );
  assert.equal(alreadyFulfilled, null);

  // Occurrence outside the monthly ±7d cycle window (Nov 29 vs Nov 15 / Dec 15 = 14-16d away) does not match
  const outOfWindow = findBestRecurringOccurrenceMatch(
    {
      description: 'Swisscom Fiber',
      amount: 65,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-29',
    },
    rules,
    [],
  );
  assert.equal(outOfWindow, null);
});

test('findMatchingFutureTransactions supports name + ±20% price, category + ±15% price, and enforces ±14d window', () => {
  const existing: Transaction[] = [
    {
      id: 'fut-name',
      description: 'Dentist appointment',
      amount: 100,
      currency: 'CHF',
      type: 'expense',
      date: '2026-12-05',
      paid: false,
      category: 'Health',
    },
    {
      id: 'fut-cat',
      description: 'Dinner out',
      amount: 50,
      currency: 'CHF',
      type: 'expense',
      date: '2026-12-01',
      paid: false,
      category: 'Dining',
    },
    {
      id: 'fut-far',
      description: 'Dinner out',
      amount: 50,
      currency: 'CHF',
      type: 'expense',
      date: '2026-12-20', // 20 days away (> 14d)
      paid: false,
      category: 'Dining',
    },
    {
      id: 'fut-ignored',
      description: 'Dinner out',
      amount: 50,
      currency: 'CHF',
      type: 'expense',
      date: '2026-12-01',
      paid: false,
      ignored: true,
      category: 'Dining',
    },
  ];

  // Name match within ±20% (118 CHF vs 100 CHF = +18%)
  const nameMatch = findBestFutureMatch(
    { description: 'Zurich Dentist Clinic', amount: 118, currency: 'CHF', type: 'expense', date: '2026-11-30' },
    existing,
  );
  assert.ok(nameMatch);
  assert.equal(nameMatch.transaction.id, 'fut-name');
  assert.ok(nameMatch.reasons.includes('name'));
  assert.ok(nameMatch.reasons.includes('close-price'));

  // Category match within ±15% (56 CHF vs 50 CHF = +12%), ignoring >14d and ignored entries
  const catMatches = findMatchingFutureTransactions(
    { description: 'Ristorante Bella', amount: 56, currency: 'CHF', type: 'expense', date: '2026-11-30', category: 'Dining' },
    existing,
  );
  assert.deepEqual(catMatches.map(m => m.transaction.id), ['fut-cat']);

  // Category match outside ±25% and ±10 units (65 CHF vs 50 CHF = +30%, +15 CHF) does not match
  const tooFarPrice = findBestFutureMatch(
    { description: 'Ristorante Bella', amount: 65, currency: 'CHF', type: 'expense', date: '2026-11-30', category: 'Dining' },
    existing,
  );
  assert.equal(tooFarPrice, null);

  // Category match with ±25% / ±10 CHF floor catches 31 CHF planned pizza vs 37 CHF dinner (+19.35%, +6 CHF)
  const pizzaMatch = findBestFutureMatch(
    { description: 'Ristorante Da Luigi', amount: 37, currency: 'CHF', type: 'expense', date: '2026-11-30', category: 'Dining' },
    [
      {
        id: 'fut-pizza-31',
        description: 'Pizza',
        amount: 31,
        currency: 'CHF',
        type: 'expense',
        date: '2026-12-01',
        paid: false,
        category: 'Dining',
      },
    ],
  );
  assert.ok(pizzaMatch);
  assert.equal(pizzaMatch.transaction.id, 'fut-pizza-31');
  assert.ok(pizzaMatch.reasons.includes('category'));
  assert.ok(pizzaMatch.reasons.includes('close-price'));
});

test('findOverdueUnpaidTransactionIds flags unpaid planned transactions 7+ days past due', () => {
  const refDate = new Date(2026, 10, 30); // 2026-11-30
  const txs: Transaction[] = [
    {
      id: 'overdue-7d',
      description: 'Planned Pizza',
      amount: 31,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-23', // exactly 7 days ago
      paid: false,
      category: 'Dining',
    },
    {
      id: 'overdue-10d',
      description: 'Planned Concert',
      amount: 80,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-20', // 10 days ago
      paid: false,
      category: 'Entertainment',
    },
    {
      id: 'recent-6d',
      description: 'Recent Unpaid',
      amount: 40,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-24', // 6 days ago (< 7d)
      paid: false,
      category: 'Dining',
    },
    {
      id: 'future-unpaid',
      description: 'Future Flight',
      amount: 200,
      currency: 'CHF',
      type: 'expense',
      date: '2026-12-10',
      paid: false,
      category: 'Travel',
    },
    {
      id: 'overdue-paid',
      description: 'Already Paid',
      amount: 50,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-15',
      paid: true,
      category: 'Dining',
    },
    {
      id: 'overdue-ignored',
      description: 'Ignored Unpaid',
      amount: 50,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-15',
      paid: false,
      ignored: true,
      category: 'Dining',
    },
    {
      id: 'overdue-already-flagged',
      description: 'Already In Unverified',
      amount: 50,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-15',
      paid: false,
      needsReview: true,
      category: 'Dining',
    },
  ];

  assert.equal(isOverdueUnpaidTransaction(txs[0], refDate), true);
  assert.equal(isOverdueUnpaidTransaction(txs[2], refDate), false);
  assert.deepEqual(
    findOverdueUnpaidTransactionIds(txs, refDate),
    ['overdue-7d', 'overdue-10d'],
  );
});

test('buildMergedTransaction preserves incoming actuals, inherits planned metadata, and supports name toggle', () => {
  const incoming: Transaction = {
    id: 'inc-1',
    description: 'Trattoria Da Mario',
    amount: 31,
    currency: 'CHF',
    type: 'expense',
    date: '2026-11-30',
    paid: true,
    source: 'todoist',
    accountId: 'acc-ubs',
    needsReview: true,
  };
  const futureTx: Transaction = {
    id: 'fut-1',
    description: 'pizza',
    amount: 30,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-03',
    paid: false,
    category: 'Dining',
    projectId: 'proj-trip',
    estimateBudgetId: 'est-food',
    accountId: 'acc-revolut',
  };

  const keepIncomingName = buildMergedTransaction(incoming, futureTx, { useFutureName: false });
  assert.equal(keepIncomingName.id, 'inc-1');
  assert.equal(keepIncomingName.description, 'Trattoria Da Mario');
  assert.equal(keepIncomingName.originalDescription, undefined);
  assert.equal(keepIncomingName.date, '2026-11-30');
  assert.equal(keepIncomingName.amount, 31);
  assert.equal(keepIncomingName.accountId, 'acc-ubs');
  assert.equal(keepIncomingName.category, 'Dining');
  assert.equal(keepIncomingName.projectId, 'proj-trip');
  assert.equal(keepIncomingName.estimateBudgetId, 'est-food');
  assert.equal(keepIncomingName.paid, true);
  assert.equal(keepIncomingName.needsReview, false);

  const usePlannedName = buildMergedTransaction(incoming, futureTx, { useFutureName: true });
  assert.equal(usePlannedName.description, 'pizza');
  assert.equal(usePlannedName.originalDescription, 'Trattoria Da Mario');
});

test('buildMergedTransaction supports choosing incoming or matched currency and amount on conflict', () => {
  const incoming: Transaction = {
    id: 'inc-eur',
    description: 'Hotel Milan',
    amount: 120,
    currency: 'EUR',
    type: 'expense',
    date: '2026-11-30',
    paid: true,
    source: 'email',
    needsReview: true,
  };
  const futureTx: Transaction = {
    id: 'fut-chf',
    description: 'Hotel Milan',
    amount: 114,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-01',
    paid: false,
    category: 'Travel',
    projectId: 'proj-milan',
  };

  const keepIncoming = buildMergedTransaction(incoming, futureTx, { useFutureAmount: false });
  assert.equal(keepIncoming.amount, 120);
  assert.equal(keepIncoming.currency, 'EUR');
  assert.equal(keepIncoming.projectId, 'proj-milan');

  const keepMatched = buildMergedTransaction(incoming, futureTx, { useFutureAmount: true });
  assert.equal(keepMatched.amount, 114);
  assert.equal(keepMatched.currency, 'CHF');
  assert.equal(keepMatched.projectId, 'proj-milan');
});

test('isDateWithinProject and isProjectActiveOnDate handle bounded, open-ended, and undated projects', () => {
  const conference: Project = {
    id: 'p-conf',
    name: 'Zurich Conference',
    startDate: '2026-11-28',
    endDate: '2026-12-02',
  };
  assert.equal(isDateWithinProject('2026-11-27', conference), false);
  assert.equal(isDateWithinProject('2026-11-28', conference), true);
  assert.equal(isDateWithinProject('2026-11-30', conference), true);
  assert.equal(isDateWithinProject('2026-12-02', conference), true);
  assert.equal(isDateWithinProject('2026-12-03', conference), false);
  assert.equal(isProjectActiveOnDate(conference, '2026-11-30'), true);
  assert.equal(isProjectActiveOnDate({ ...conference, archived: true }, '2026-11-30'), false);

  const startOnly: Project = { id: 'p-start', name: 'Ongoing', startDate: '2026-11-10' };
  assert.equal(isDateWithinProject('2026-11-09', startOnly), false);
  assert.equal(isDateWithinProject('2026-11-10', startOnly), true);
  assert.equal(isDateWithinProject('2026-12-01', startOnly), true);

  const undated: Project = { id: 'p-none', name: 'No Dates' };
  assert.equal(isDateWithinProject('2026-11-30', undated), false);
});

test('findBestProjectSuggestion recommends project and matching sub-budget (e.g. Meals) during conference dates', () => {
  const conference: Project = {
    id: 'p-conf',
    name: 'AI Conference',
    startDate: '2026-11-28',
    endDate: '2026-12-02',
  };
  const estimates: ProjectItem[] = [
    { id: 'est-meals', projectId: 'p-conf', description: 'Meals', amount: 300, currency: 'CHF', type: 'expense', paid: false, isEstimate: true },
    { id: 'est-hotel', projectId: 'p-conf', description: 'Hotel', amount: 800, currency: 'CHF', type: 'expense', paid: false, isEstimate: true },
    { id: 'est-transport', projectId: 'p-conf', description: 'Transport', amount: 150, currency: 'CHF', type: 'expense', paid: false, isEstimate: true },
  ];

  // Meal with Dining category during conference dates -> recommends Meals sub-budget
  const lunchTx: Transaction = {
    id: 'tx-1',
    description: 'Bistro Central',
    amount: 24.5,
    currency: 'CHF',
    type: 'expense',
    date: '2026-11-30',
    paid: true,
    category: 'Dining',
    source: 'todoist',
    needsReview: true,
  };
  const lunchSuggestion = findBestProjectSuggestion(lunchTx, [conference], estimates);
  assert.ok(lunchSuggestion);
  assert.equal(lunchSuggestion.project.id, 'p-conf');
  assert.equal(lunchSuggestion.recommendedEstimate?.id, 'est-meals');

  // Uncategorized scraped transaction matching meal keywords ("Starbucks") -> still recommends Meals
  const coffeeTx: Transaction = {
    id: 'tx-2',
    description: 'Starbucks Zurich HB',
    amount: 7.2,
    currency: 'CHF',
    type: 'expense',
    date: '2026-11-29',
    paid: true,
    source: 'email',
    needsReview: true,
  };
  const coffeeSuggestion = findBestProjectSuggestion(coffeeTx, [conference], estimates);
  assert.ok(coffeeSuggestion);
  assert.equal(coffeeSuggestion.recommendedEstimate?.id, 'est-meals');

  // Transport merchant ("Uber") -> recommends Transport sub-budget
  const uberTx: Transaction = {
    id: 'tx-3',
    description: 'Uber Trip',
    amount: 19,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-01',
    paid: true,
    source: 'email',
    needsReview: true,
  };
  const uberSuggestion = findBestProjectSuggestion(uberTx, [conference], estimates);
  assert.ok(uberSuggestion);
  assert.equal(uberSuggestion.recommendedEstimate?.id, 'est-transport');

  // Unknown merchant during conference dates -> recommends project with all estimates as quick picks
  const unknownTx: Transaction = {
    id: 'tx-4',
    description: 'Random Corner Kiosk',
    amount: 12,
    currency: 'CHF',
    type: 'expense',
    date: '2026-11-30',
    paid: true,
    source: 'todoist',
    needsReview: true,
  };
  const unknownSuggestion = findBestProjectSuggestion(unknownTx, [conference], estimates);
  assert.ok(unknownSuggestion);
  assert.equal(unknownSuggestion.project.id, 'p-conf');
  assert.equal(unknownSuggestion.recommendedEstimate, undefined);
  assert.equal(unknownSuggestion.otherEstimates.length, 3);

  // Transaction outside conference dates -> no suggestion
  const outsideTx: Transaction = { ...lunchTx, id: 'tx-5', date: '2026-12-05' };
  assert.equal(findBestProjectSuggestion(outsideTx, [conference], estimates), null);

  // Already assigned to a project -> no suggestion
  const assignedTx: Transaction = { ...lunchTx, id: 'tx-6', projectId: 'p-conf' };
  assert.equal(findBestProjectSuggestion(assignedTx, [conference], estimates), null);
});

test('findProjectSuggestionsForTransaction prefers narrower date range and learns from linked estimate history', () => {
  const broadProject: Project = {
    id: 'p-broad',
    name: 'Autumn Work Travel',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
  };
  const narrowProject: Project = {
    id: 'p-narrow',
    name: 'Basel Workshop',
    startDate: '2026-11-18',
    endDate: '2026-11-20',
  };
  const customEstimate: ProjectItem = {
    id: 'est-swag',
    projectId: 'p-narrow',
    description: 'Team Swag',
    amount: 200,
    currency: 'CHF',
    type: 'expense',
    paid: false,
    isEstimate: true,
  };
  const priorLinkedTx: Transaction = {
    id: 'tx-prev',
    description: 'PrintShop Basel',
    amount: 45,
    currency: 'CHF',
    type: 'expense',
    date: '2026-11-18',
    paid: true,
    category: 'Shopping',
    projectId: 'p-narrow',
    estimateBudgetId: 'est-swag',
  };
  const newTx: Transaction = {
    id: 'tx-new',
    description: 'Local Boutique',
    amount: 30,
    currency: 'CHF',
    type: 'expense',
    date: '2026-11-19',
    paid: true,
    category: 'Shopping',
    needsReview: true,
  };

  const suggestions = findProjectSuggestionsForTransaction(
    newTx,
    [broadProject, narrowProject],
    [customEstimate],
    [priorLinkedTx, newTx],
  );
  assert.equal(suggestions.length, 2);
  assert.equal(suggestions[0].project.id, 'p-narrow');
  assert.equal(suggestions[0].recommendedEstimate?.id, 'est-swag');
  assert.equal(suggestions[0].estimateMatchReason, 'history');
});

test('findBestProjectSuggestion uses explicit estimate category when enabled and ignores it when disabled', () => {
  const trip: Project = {
    id: 'p-trip',
    name: 'Milan Trip',
    startDate: '2026-12-10',
    endDate: '2026-12-14',
  };
  const estimates: ProjectItem[] = [
    {
      id: 'est-getting-around',
      projectId: 'p-trip',
      description: 'Getting around',
      amount: 120,
      currency: 'EUR',
      type: 'expense',
      paid: false,
      isEstimate: true,
      category: 'Transport',
    },
    {
      id: 'est-fun',
      projectId: 'p-trip',
      description: 'Fun stuff',
      amount: 100,
      currency: 'EUR',
      type: 'expense',
      paid: false,
      isEstimate: true,
      category: 'Entertainment',
    },
  ];
  const tx: Transaction = {
    id: 'tx-atm',
    description: 'ATM Milano',
    amount: 4.5,
    currency: 'EUR',
    type: 'expense',
    date: '2026-12-11',
    paid: true,
    category: 'Transport',
    needsReview: true,
  };

  const withCategories = findBestProjectSuggestion(tx, [trip], estimates, [], {
    useProjectCategories: true,
  });
  assert.ok(withCategories);
  assert.equal(withCategories.recommendedEstimate?.id, 'est-getting-around');
  assert.equal(withCategories.estimateMatchReason, 'category');

  const withoutCategories = findBestProjectSuggestion(tx, [trip], estimates, [], {
    useProjectCategories: false,
  });
  assert.ok(withoutCategories);
  assert.equal(withoutCategories.recommendedEstimate, undefined);
});

test('findBestProjectItemMatch matches unpaid sub-items and standalone items inside and before project dates', () => {
  const trip: Project = {
    id: 'p-milan',
    name: 'Milan Trip',
    startDate: '2026-12-10',
    endDate: '2026-12-14',
  };
  const transportEstimate: ProjectItem = {
    id: 'est-transport',
    projectId: 'p-milan',
    description: 'Transportation',
    amount: 200,
    currency: 'CHF',
    type: 'expense',
    paid: false,
    isEstimate: true,
    category: 'Transport',
  };
  const trainTicketSubItem: ProjectItem = {
    id: 'sub-train',
    projectId: 'p-milan',
    parentEstimateId: 'est-transport',
    description: 'Train ticket to Milan',
    amount: 68,
    currency: 'CHF',
    type: 'expense',
    paid: false,
    isEstimate: false,
  };
  const paidSubItem: ProjectItem = {
    id: 'sub-paid',
    projectId: 'p-milan',
    parentEstimateId: 'est-transport',
    description: 'Metro pass',
    amount: 15,
    currency: 'CHF',
    type: 'expense',
    paid: true,
    isEstimate: false,
  };
  const standaloneHotel: ProjectItem = {
    id: 'item-hotel',
    projectId: 'p-milan',
    description: 'Hotel Centrale',
    amount: 320,
    currency: 'CHF',
    type: 'expense',
    paid: false,
    isEstimate: false,
    category: 'Housing',
  };
  const items = [transportEstimate, trainTicketSubItem, paidSubItem, standaloneHotel];

  // 1. Ticket bought 12 days BEFORE trip starts matches by name + similar price
  const earlyTicketTx: Transaction = {
    id: 'tx-early-train',
    description: 'SBB Train ticket Milan',
    amount: 69.5,
    currency: 'CHF',
    type: 'expense',
    date: '2026-11-28',
    paid: true,
    category: 'Transport',
    needsReview: true,
  };
  const earlyMatch = findBestProjectItemMatch(earlyTicketTx, [trip], items, {
    useProjectCategories: true,
  });
  assert.ok(earlyMatch);
  assert.equal(earlyMatch.item.id, 'sub-train');
  assert.equal(earlyMatch.parentEstimate?.id, 'est-transport');
  assert.equal(earlyMatch.withinProjectDates, false);

  // 2. Standalone hotel paid during trip matches by exact price + category
  const hotelTx: Transaction = {
    id: 'tx-hotel',
    description: 'Booking.com',
    amount: 320,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-10',
    paid: true,
    category: 'Housing',
    needsReview: true,
  };
  const hotelMatch = findBestProjectItemMatch(hotelTx, [trip], items, {
    useProjectCategories: true,
  });
  assert.ok(hotelMatch);
  assert.equal(hotelMatch.item.id, 'item-hotel');
  assert.equal(hotelMatch.parentEstimate, undefined);
  assert.equal(hotelMatch.withinProjectDates, true);
  assert.ok(hotelMatch.reasons.includes('exact-price'));

  // 3. Already-paid sub-item is never suggested
  const metroTx: Transaction = {
    id: 'tx-metro',
    description: 'Metro pass',
    amount: 15,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-11',
    paid: true,
    category: 'Transport',
    needsReview: true,
  };
  assert.equal(findBestProjectItemMatch(metroTx, [trip], items), null);

  // 4. Outside project dates, a planned item with a matching expected date (±14d),
  //    same category, and close price (e.g. FX conversion CHF vs EUR) still matches
  const concertItem: ProjectItem = {
    id: 'item-concert',
    projectId: 'p-milan',
    description: 'Concerto Mobrici',
    amount: 39.68,
    currency: 'EUR',
    type: 'expense',
    date: '2026-12-01',
    paid: false,
    isEstimate: false,
    category: 'Entertainment',
  };
  const ticketoneTx: Transaction = {
    id: 'tx-ticketone',
    description: 'ecomm. @ticketone.it',
    amount: 39.68,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-01',
    paid: true,
    category: 'Entertainment',
    needsReview: true,
  };
  const concertMatch = findBestProjectItemMatch(ticketoneTx, [trip], [concertItem], {
    useProjectCategories: true,
  });
  assert.ok(concertMatch);
  assert.equal(concertMatch.item.id, 'item-concert');
  assert.ok(concertMatch.reasons.includes('close-price'));
  assert.ok(concertMatch.reasons.includes('category'));

  // Without a near expected date, same category + close price outside project dates does not false-positive
  const farConcertTx: Transaction = { ...ticketoneTx, id: 'tx-ticketone-far', date: '2026-11-01' };
  assert.equal(
    findBestProjectItemMatch(farConcertTx, [trip], [concertItem], { useProjectCategories: true }),
    null,
  );
});

test('match-simulator built-in sandbox scenarios all produce their expected outcomes', () => {
  const { world, scenarios } = buildSandboxDataset('CHF', new Date(2026, 10, 30));
  assert.equal(scenarios.length, 8);
  for (const sc of scenarios) {
    const res = evaluateMatchPipeline(sc.incoming, world);
    assert.equal(
      res.outcome,
      sc.expectedOutcome,
      `Scenario "${sc.title}" expected ${sc.expectedOutcome} but got ${res.outcome}`,
    );
  }
});

test('project-day exclusion helpers handle overlapping, archived, ignored, and start-only projects', () => {
  const refNow = new Date(2026, 10, 30); // 2026-11-30
  const projects: Project[] = [
    { id: 'p1', name: 'Trip A', startDate: '2026-12-05', endDate: '2026-12-10' }, // 6 days
    { id: 'p2', name: 'Trip B (overlaps A)', startDate: '2026-12-08', endDate: '2026-12-12' }, // extends by 2 days -> 8 total (5..12)
    { id: 'p3', name: 'Ignored Trip', startDate: '2026-12-15', endDate: '2026-12-20', ignored: true },
    { id: 'p4', name: 'Archived Trip', startDate: '2026-12-15', endDate: '2026-12-20', archived: true },
    { id: 'p5', name: 'Undated Project' },
  ];

  const intervals = getActiveProjectDayIntervals(projects);
  assert.equal(intervals.length, 1);

  // Projection window: 2026-12-01 .. 2026-12-31 (31 days)
  const totalDays = getProjectionDays('2026-12-31', 1, refNow);
  assert.equal(totalDays, 31);
  const projectDays = getProjectionProjectDays(projects, '2026-12-31', 1, refNow);
  assert.equal(projectDays, 8);

  // Daily bucket on 2026-12-07 (inside project) vs 2026-12-15 (only ignored/archived)
  assert.equal(countProjectDaysInRange(new Date(2026, 11, 7), new Date(2026, 11, 7), intervals), 1);
  assert.equal(countProjectDaysInRange(new Date(2026, 11, 15), new Date(2026, 11, 15), intervals), 0);

  // Weekly bucket Mon 2026-12-07 .. Sun 2026-12-13 covers 6 project days (7..12)
  assert.equal(countProjectDaysInRange(new Date(2026, 11, 7), new Date(2026, 11, 13), intervals), 6);

  // Start-only project is treated as ongoing from startDate onward
  const withStartOnly: Project[] = [
    ...projects,
    { id: 'p6', name: 'Long Stay', startDate: '2026-12-25' }, // 25..31 = 7 days in Dec
  ];
  assert.equal(getProjectionProjectDays(withStartOnly, '2026-12-31', 1, refNow), 15);
});

test('transfer-utils classifies visible/excluded account transfers and cashflow linkage', () => {
  const accounts: Account[] = [
    { id: 'checking', name: 'Checking', currency: 'CHF', balance: 5000 },
    { id: 'revolut', name: 'Revolut', currency: 'EUR', balance: 1000 },
    { id: 'emergency', name: 'Emergency Fund', currency: 'CHF', balance: 10000, excludeFromProjection: true },
    { id: 'invest', name: 'Investments', currency: 'USD', balance: 20000, excludeFromProjection: true },
  ];
  const accountById = new Map(accounts.map(a => [a.id, a]));

  // Visible -> Visible transfer is neutral (no cashflow impact)
  const visToVis = { type: 'transfer' as const, accountId: 'checking', toAccountId: 'revolut' };
  assert.equal(getEffectiveCashflowType(visToVis, accountById), null);
  assert.equal(isNeutralTransfer(visToVis, accountById), true);
  assert.equal(isLinkedToVisibleAccount(visToVis, accountById), true);
  assert.equal(formatTransferAccounts(visToVis, accountById), 'Checking → Revolut');

  // Hidden -> Hidden transfer is also neutral
  const hidToHid = { type: 'transfer' as const, accountId: 'emergency', toAccountId: 'invest' };
  assert.equal(getEffectiveCashflowType(hidToHid, accountById), null);
  assert.equal(isNeutralTransfer(hidToHid, accountById), true);
  assert.equal(isLinkedToVisibleAccount(hidToHid, accountById), false);

  // Visible -> Hidden counts as expense and is linked to visible account
  const visToHid = { type: 'transfer' as const, accountId: 'checking', toAccountId: 'emergency' };
  assert.equal(getEffectiveCashflowType(visToHid, accountById), 'expense');
  assert.equal(isNeutralTransfer(visToHid, accountById), false);
  assert.equal(isLinkedToVisibleAccount(visToHid, accountById), true);

  // Hidden -> Visible counts as revenue and is linked to visible account
  const hidToVis = { type: 'transfer' as const, accountId: 'emergency', toAccountId: 'checking' };
  assert.equal(getEffectiveCashflowType(hidToVis, accountById), 'revenue');
  assert.equal(isNeutralTransfer(hidToVis, accountById), false);
  assert.equal(isLinkedToVisibleAccount(hidToVis, accountById), true);

  // Regular expense on excluded account does not count in visible cash flow
  assert.equal(getEffectiveCashflowType({ type: 'expense', accountId: 'emergency' }, accountById), null);
  assert.equal(getEffectiveCashflowType({ type: 'expense', accountId: 'checking' }, accountById), 'expense');
  assert.equal(getEffectiveCashflowType({ type: 'revenue' }, accountById), 'revenue');
});

test('transfer-utils handles investment optional source and destination accounts', () => {
  const accounts: Account[] = [
    { id: 'checking', name: 'Checking', currency: 'CHF', balance: 5000 },
    { id: 'broker-vis', name: 'Brokerage', currency: 'CHF', balance: 2000 },
    { id: 'etf-hid', name: 'Vanguard ETF', currency: 'CHF', balance: 15000, excludeFromProjection: true },
    { id: 'pension-hid', name: '3a Pension', currency: 'CHF', balance: 8000, excludeFromProjection: true },
  ];
  const accountById = new Map(accounts.map(a => [a.id, a]));

  // 1. Overall funds -> external (neither account set)
  const overallToAir = { type: 'investment' as const };
  assert.equal(getEffectiveCashflowType(overallToAir, accountById), 'investment');
  assert.equal(isLinkedToVisibleAccount(overallToAir, accountById), false);
  assert.equal(isUnlinkedSourceToVisibleDest(overallToAir, accountById), false);
  assert.equal(formatInvestmentAccounts(overallToAir, accountById), undefined);

  // 2. Visible account -> external
  const visToAir = { type: 'investment' as const, accountId: 'checking' };
  assert.equal(getEffectiveCashflowType(visToAir, accountById), 'investment');
  assert.equal(isLinkedToVisibleAccount(visToAir, accountById), true);
  assert.equal(isUnlinkedSourceToVisibleDest(visToAir, accountById), false);
  assert.equal(formatInvestmentAccounts(visToAir, accountById), 'Checking');

  // 3. Excluded account -> external
  const hidToAir = { type: 'investment' as const, accountId: 'etf-hid' };
  assert.equal(getEffectiveCashflowType(hidToAir, accountById), null);
  assert.equal(isLinkedToVisibleAccount(hidToAir, accountById), false);
  assert.equal(isUnlinkedSourceToVisibleDest(hidToAir, accountById), false);

  // 4. Visible account -> excluded investment account (classic investment transfer)
  const visToHid = { type: 'investment' as const, accountId: 'checking', toAccountId: 'etf-hid' };
  assert.equal(getEffectiveCashflowType(visToHid, accountById), 'investment');
  assert.equal(isLinkedToVisibleAccount(visToHid, accountById), true);
  assert.equal(isUnlinkedSourceToVisibleDest(visToHid, accountById), false);
  assert.equal(isNeutralTransfer(visToHid, accountById), false);
  assert.equal(formatInvestmentAccounts(visToHid, accountById), 'Checking → Vanguard ETF');

  // 5. Overall funds -> excluded investment account
  const overallToHid = { type: 'investment' as const, toAccountId: 'etf-hid' };
  assert.equal(getEffectiveCashflowType(overallToHid, accountById), 'investment');
  assert.equal(isLinkedToVisibleAccount(overallToHid, accountById), false);
  assert.equal(isUnlinkedSourceToVisibleDest(overallToHid, accountById), false);
  assert.equal(formatInvestmentAccounts(overallToHid, accountById), '→ Vanguard ETF');

  // 6. Visible account -> visible investment account (neutral to visible cashflow, not collapsed as transfer)
  const visToVis = { type: 'investment' as const, accountId: 'checking', toAccountId: 'broker-vis' };
  assert.equal(getEffectiveCashflowType(visToVis, accountById), null);
  assert.equal(isLinkedToVisibleAccount(visToVis, accountById), true);
  assert.equal(isUnlinkedSourceToVisibleDest(visToVis, accountById), false);
  assert.equal(isNeutralTransfer(visToVis, accountById), false);

  // 7. Overall funds -> visible investment account (needs currentCash offset when paid)
  const overallToVis = { type: 'investment' as const, toAccountId: 'broker-vis' };
  assert.equal(getEffectiveCashflowType(overallToVis, accountById), null);
  assert.equal(isLinkedToVisibleAccount(overallToVis, accountById), true);
  assert.equal(isUnlinkedSourceToVisibleDest(overallToVis, accountById), true);

  // 8. Excluded -> visible (returning funds into visible cashflow)
  const hidToVis = { type: 'investment' as const, accountId: 'etf-hid', toAccountId: 'checking' };
  assert.equal(getEffectiveCashflowType(hidToVis, accountById), 'revenue');
  assert.equal(isLinkedToVisibleAccount(hidToVis, accountById), true);
  assert.equal(isUnlinkedSourceToVisibleDest(hidToVis, accountById), false);

  // 9. Excluded -> excluded
  const hidToHid = { type: 'investment' as const, accountId: 'etf-hid', toAccountId: 'pension-hid' };
  assert.equal(getEffectiveCashflowType(hidToHid, accountById), null);
  assert.equal(isLinkedToVisibleAccount(hidToHid, accountById), false);
  assert.equal(isUnlinkedSourceToVisibleDest(hidToHid, accountById), false);
});

test('getEstimateBudgetCalculations releases unused remainder when closed and preserves overdraft', () => {
  const estOpen: ProjectItem = {
    id: 'est-emg',
    projectId: 'p1',
    description: 'Emergency (10%)',
    amount: 100,
    currency: 'CHF',
    type: 'expense',
    paid: false,
    isEstimate: true,
    isEmergency: true,
  };
  const subPaid: ProjectItem = {
    id: 'sub-1',
    projectId: 'p1',
    parentEstimateId: 'est-emg',
    description: 'Umbrella',
    amount: 35,
    currency: 'CHF',
    type: 'expense',
    paid: true,
  };

  // While open: 65 CHF remains reserved as unpaid
  const openCalc = getEstimateBudgetCalculations(estOpen, [estOpen, subPaid], 'CHF');
  assert.equal(openCalc.isClosed, false);
  assert.equal(openCalc.remainingAmount, 65);
  assert.equal(openCalc.savedAmount, 0);
  assert.equal(openCalc.effectiveAmount, 100);
  assert.equal(openCalc.effectivePaidCHF, 35);
  assert.equal(openCalc.effectiveUnpaidCHF, 65);

  // When closed: remaining drops to 0, savedAmount = 65, unpaid drops to 0 (enabling archive)
  const estClosed: ProjectItem = { ...estOpen, closed: true };
  const closedCalc = getEstimateBudgetCalculations(estClosed, [estClosed, subPaid], 'CHF');
  assert.equal(closedCalc.isClosed, true);
  assert.equal(closedCalc.remainingAmount, 0);
  assert.equal(closedCalc.savedAmount, 65);
  assert.equal(closedCalc.effectiveAmount, 35);
  assert.equal(closedCalc.effectivePaidCHF, 35);
  assert.equal(closedCalc.effectiveUnpaidCHF, 0);
  assert.equal(closedCalc.isOverBudget, false);

  // Over-budget closed estimate still reports overdraft accurately
  const subBig: ProjectItem = {
    id: 'sub-2',
    projectId: 'p1',
    parentEstimateId: 'est-emg',
    description: 'Missed train',
    amount: 90,
    currency: 'CHF',
    type: 'expense',
    paid: true,
  };
  const overCalc = getEstimateBudgetCalculations(estClosed, [estClosed, subPaid, subBig], 'CHF');
  assert.equal(overCalc.isClosed, true);
  assert.equal(overCalc.isOverBudget, true);
  assert.equal(overCalc.overdraftAmount, 25);
  assert.equal(overCalc.savedAmount, 0);
  assert.equal(overCalc.effectiveAmount, 125);
});

test('getProjectEmergencyAmount returns 0 when project is locked or has a fixed Emergency estimate', () => {
  const baseItems: ProjectItem[] = [
    { id: 'i1', projectId: 'p1', description: 'Flight', amount: 1000, currency: 'CHF', type: 'expense', paid: false },
  ];

  // Unlocked with live emergencyPercent
  const unlocked: Project = { id: 'p1', name: 'Trip', emergencyPercent: 10 };
  assert.equal(getProjectEmergencyAmount(unlocked, baseItems, 'CHF'), 100);

  // Locked project returns 0 even if emergencyPercent were present
  const locked: Project = { id: 'p1', name: 'Trip', emergencyPercent: 10, budgetBaseline: 1100, budgetBaselineCurrency: 'CHF' };
  assert.equal(getProjectEmergencyAmount(locked, baseItems, 'CHF'), 0);

  // Unlocked project that already has a fixed Emergency estimate returns 0
  const withFixedEmergency: ProjectItem[] = [
    ...baseItems,
    { id: 'est-emg', projectId: 'p1', description: 'Emergency (10%)', amount: 100, currency: 'CHF', type: 'expense', paid: false, isEstimate: true, isEmergency: true },
  ];
  assert.equal(getProjectEmergencyAmount(unlocked, withFixedEmergency, 'CHF'), 0);
});

test('findProjectSuggestionsForTransaction uses Emergency strictly as a fallback when no category estimate matches', () => {
  const trip: Project = {
    id: 'p-trip',
    name: 'Tokyo Trip',
    startDate: '2026-12-01',
    endDate: '2026-12-10',
    budgetBaseline: 1100,
    budgetBaselineCurrency: 'CHF',
  };
  const foodEst: ProjectItem = {
    id: 'est-food',
    projectId: 'p-trip',
    description: 'Food',
    category: 'Dining',
    amount: 300,
    currency: 'CHF',
    type: 'expense',
    paid: false,
    isEstimate: true,
  };
  const emergencyEst: ProjectItem = {
    id: 'est-emg',
    projectId: 'p-trip',
    description: 'Emergency (10%)',
    amount: 100,
    currency: 'CHF',
    type: 'expense',
    paid: false,
    isEstimate: true,
    isEmergency: true,
  };

  // Historical transaction previously linked to Emergency with category 'Dining'
  // should NOT cause Emergency to steal future Dining transactions via history scoring.
  const pastEmergencyTx: Transaction = {
    id: 'tx-past',
    description: 'Emergency Ramen',
    amount: 20,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-02',
    paid: true,
    category: 'Dining',
    projectId: 'p-trip',
    estimateBudgetId: 'est-emg',
  };

  // 1. Dining expense matches Food estimate (not Emergency)
  const dinnerTx: Transaction = {
    id: 'tx-dinner',
    description: 'Sushi Izakaya',
    amount: 45,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-03',
    paid: true,
    category: 'Dining',
  };
  const dinnerSug = findBestProjectSuggestion(dinnerTx, [trip], [foodEst, emergencyEst], [pastEmergencyTx]);
  assert.ok(dinnerSug);
  assert.equal(dinnerSug.recommendedEstimate?.id, 'est-food');
  assert.equal(dinnerSug.estimateMatchReason, 'category');

  // 2. Unmatched surprise expense falls back to Emergency as primary suggestion
  const umbrellaTx: Transaction = {
    id: 'tx-umbrella',
    description: '7-Eleven Umbrella',
    amount: 12,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-04',
    paid: true,
    category: 'Misc',
  };
  const umbrellaSug = findBestProjectSuggestion(umbrellaTx, [trip], [foodEst, emergencyEst], [pastEmergencyTx]);
  assert.ok(umbrellaSug);
  assert.equal(umbrellaSug.recommendedEstimate?.id, 'est-emg');
  assert.equal(umbrellaSug.estimateMatchReason, 'emergency-fallback');
  assert.deepEqual(umbrellaSug.otherEstimates.map(e => e.id), ['est-food']);

  // 3. Closed Emergency estimate is NOT suggested
  const closedEmergencyEst: ProjectItem = { ...emergencyEst, closed: true };
  const closedSug = findBestProjectSuggestion(umbrellaTx, [trip], [foodEst, closedEmergencyEst], [pastEmergencyTx]);
  assert.ok(closedSug);
  assert.equal(closedSug.recommendedEstimate, undefined);
});

test('MacroDroid 5.x .macro exports emit valid Gson schema and consistent magic text', () => {
  const payJson = JSON.parse(buildMacroDroidTemplateJson('tok_123', 'proj_456'));
  assert.equal(payJson.macroExportVersion, 1);
  assert.equal(payJson.macro.m_triggerList[0].m_classType, 'NotificationTrigger');
  assert.equal(payJson.macro.m_actionList[0].m_classType, 'HttpRequestAction');
  assert.equal(payJson.macro.m_actionList[0].requestConfig.requestType, 1);
  assert.equal(
    payJson.macro.m_actionList[0].requestConfig.headerParams[0].paramValue,
    'Bearer tok_123',
  );
  assert.ok(payJson.macro.m_actionList[0].requestConfig.contentBodyText.includes('[not_app_name]'));
  assert.ok(buildAndroidMacroPayloadTemplate('proj_456').includes('[not_app_name]'));

  const emailJson = JSON.parse(buildAndroidEmailMacroDroidTemplateJson('tok_123', 'proj_456'));
  assert.equal(emailJson.macroExportVersion, 1);
  assert.equal(emailJson.macro.m_triggerList[0].enableRegex, true);
  assert.ok(emailJson.macro.m_triggerList[0].m_packageNameList.includes('com.google.android.gm'));
  assert.ok(emailJson.macro.m_actionList[0].requestConfig.contentBodyText.includes('\\"source\\":\\"email\\"'));
});

test('Phone P2P pairing URL encodes and parses pairId + secret cleanly', () => {
  const url = buildPairingUrl('https://example.github.io/budget-tracker/', {
    pairId: 'abcd1234ef56',
    secret: 'supersecretkey9988',
  });
  assert.ok(url.startsWith('https://example.github.io/budget-tracker/#pair='));
  const hash = url.slice(url.indexOf('#'));
  const parsed = parsePairingFragment(hash);
  assert.deepEqual(parsed, { pairId: 'abcd1234ef56', secret: 'supersecretkey9988' });

  // Rejects short or malformed pairing hashes
  assert.equal(parsePairingFragment('#pair=bad&k=123'), null);
  assert.equal(parsePairingFragment('#import=hello'), null);

  // Capture pairing URL normalizes GitHub Pages subpaths, trailing slashes, and index.html
  const cfg = { pairId: 'abcd1234ef56', secret: 'supersecretkey9988' };
  assert.equal(
    buildCapturePairingUrl('https://example.github.io/budget-tracker/', cfg),
    'https://example.github.io/budget-tracker/capture.html#pair=abcd1234ef56&k=supersecretkey9988',
  );
  assert.equal(
    buildCapturePairingUrl('https://example.github.io/budget-tracker/index.html', cfg),
    'https://example.github.io/budget-tracker/capture.html#pair=abcd1234ef56&k=supersecretkey9988',
  );
  assert.equal(
    buildCapturePairingUrl('https://example.github.io/budget-tracker/capture.html', cfg),
    'https://example.github.io/budget-tracker/capture.html#pair=abcd1234ef56&k=supersecretkey9988',
  );
});

test('Gemini Vision receipt parser extracts totals, currencies, and matches accounts', () => {
  const accounts: Account[] = [
    { id: 'acc-cash', name: 'Cash', currency: 'CHF', balance: 100 },
    { id: 'acc-rev', name: 'Revolut', currency: 'EUR', balance: 500 },
  ];

  const fenced = '```json\n{"amount": 18.40, "currency": "EUR", "description": "Coop City", "type": "expense", "date": "2026-11-28", "accountName": "Revolut"}\n```';
  const parsed = parseVisionJsonResponse(fenced, { defaultCurrency: 'CHF', accounts });
  assert.ok(parsed);
  assert.equal(parsed.amount, 18.4);
  assert.equal(parsed.currency, 'EUR');
  assert.equal(parsed.description, 'Coop City');
  assert.equal(parsed.date, '2026-11-28');
  assert.equal(parsed.matchedAccount?.id, 'acc-rev');

  // Explicit accountHint from mobile chip overrides AI guess
  const withChip = parseVisionJsonResponse(fenced, {
    defaultCurrency: 'CHF',
    accounts,
    accountHint: 'Cash',
  });
  assert.equal(withChip?.matchedAccount?.id, 'acc-cash');

  // Zero amount returns null
  assert.equal(parseVisionJsonResponse('{"amount": 0}', { defaultCurrency: 'CHF', accounts }), null);
});

test('Local OCR receipt fallback parses noisy supermarket & screenshot OCR text', () => {
  const accounts: Account[] = [
    { id: 'acc-cash', name: 'Cash', currency: 'CHF', balance: 100 },
    { id: 'acc-rev', name: 'Revolut', currency: 'EUR', balance: 500 },
  ];

  const supermarketOcr = [
    'MIGROS ZURICH',
    'Order #998123',
    'Apples 3,20',
    'Bread 4,50',
    'Subtotal CHF 7,70',
    'TOTAL CHF 12, 50',
    'Date: 2026-11-30',
  ].join('\n');

  const parsed = parseOcrReceiptText(supermarketOcr, {
    defaultCurrency: 'CHF',
    accounts,
    accountHint: 'Cash',
  });
  assert.ok(parsed);
  assert.equal(parsed.amount, 12.5);
  assert.equal(parsed.currency, 'CHF');
  assert.equal(parsed.date, '2026-11-30');
  assert.equal(parsed.matchedAccount?.id, 'acc-cash');

  // Empty/unreadable OCR returns null cleanly
  assert.equal(parseOcrReceiptText('   \n  ', { defaultCurrency: 'CHF', accounts }), null);
});

test('getEstimateBudgetCalculations sorts sub-items newest-first (dated desc, reverse insertion tie-break)', () => {
  const est: ProjectItem = {
    id: 'est-1',
    projectId: 'p1',
    description: 'Food',
    amount: 200,
    currency: 'CHF',
    type: 'expense',
    paid: false,
    isEstimate: true,
  };
  const items: ProjectItem[] = [
    est,
    { id: 's-old', projectId: 'p1', parentEstimateId: 'est-1', description: 'Day 1 Lunch', amount: 20, currency: 'CHF', type: 'expense', paid: true, date: '2026-11-01', paidDate: '2026-11-01' },
    { id: 's-new-1', projectId: 'p1', parentEstimateId: 'est-1', description: 'Day 3 Breakfast', amount: 12, currency: 'CHF', type: 'expense', paid: true, date: '2026-11-03', paidDate: '2026-11-03' },
    { id: 's-mid', projectId: 'p1', parentEstimateId: 'est-1', description: 'Day 2 Dinner', amount: 35, currency: 'CHF', type: 'expense', paid: true, date: '2026-11-02', paidDate: '2026-11-02' },
    { id: 's-new-2', projectId: 'p1', parentEstimateId: 'est-1', description: 'Day 3 Coffee', amount: 5, currency: 'CHF', type: 'expense', paid: true, date: '2026-11-03', paidDate: '2026-11-03' },
    { id: 's-undated-1', projectId: 'p1', parentEstimateId: 'est-1', description: 'Planned snacks', amount: 15, currency: 'CHF', type: 'expense', paid: false },
    { id: 's-undated-2', projectId: 'p1', parentEstimateId: 'est-1', description: 'Planned water', amount: 8, currency: 'CHF', type: 'expense', paid: false },
  ];

  const calc = getEstimateBudgetCalculations(est, items, 'CHF');
  assert.deepEqual(
    calc.subItems.map((i) => i.id),
    ['s-new-2', 's-new-1', 's-mid', 's-old', 's-undated-2', 's-undated-1'],
  );
});

test('sortTransactionsAsc and sortProjectItemsAsc order upcoming items soonest-first', () => {
  const txs = [
    { id: 't-far', date: '2026-12-20' },
    { id: 't-soon', date: '2026-12-06' },
    { id: 't-mid', date: '2026-12-10' },
  ];
  assert.deepEqual(
    sortTransactionsAsc(txs).map((t) => t.id),
    ['t-soon', 't-mid', 't-far'],
  );

  const projItems = [
    { id: 'p-undated', paid: false },
    { id: 'p-far', date: '2026-12-25', paid: false },
    { id: 'p-soon', date: '2026-12-07', paid: false },
  ];
  assert.deepEqual(
    sortProjectItemsAsc(projItems).map((i) => i.id),
    ['p-soon', 'p-far', 'p-undated'],
  );
  assert.deepEqual(
    sortProjectItemsDesc(projItems).map((i) => i.id),
    ['p-far', 'p-soon', 'p-undated'],
  );
});

test('capturePipeline enforces ID, hash, and cross-source fuzzy deduplication (Apple Pay + Email receipt)', async () => {
  const store = createInMemoryDedupeStore();
  const added: Omit<Transaction, 'id'>[] = [];
  const accounts: Account[] = [{ id: 'acc-1', name: 'Revolut', currency: 'EUR', balance: 500 }];

  // 1. Apple Pay tap arrives via Vault Folder inbox
  const first = await ingestCapture(
    {
      id: 'folder:apple-pay.jsonl#0',
      channel: 'folder',
      kind: 'json',
      rawText: JSON.stringify({
        source_os: 'ios',
        amount: '14.50 EUR',
        merchant: 'Uber *Trip',
        card: 'Revolut',
        date: '2026-12-05T14:20:00.000Z',
      }),
      silentToast: true,
    },
    {
      addTransaction: (tx) => {
        added.push(tx);
        return `tx-${added.length}`;
      },
      accounts,
      defaultCurrency: 'EUR',
      dedupeStore: store,
    },
  );
  assert.equal(first.status, 'imported');
  assert.equal(added.length, 1);
  assert.equal(added[0].source, 'folder');
  assert.equal(added[0].accountId, 'acc-1');

  // 2. Exact same ID retried -> skipped by ID
  const retryId = await ingestCapture(
    {
      id: 'folder:apple-pay.jsonl#0',
      channel: 'folder',
      kind: 'json',
      rawText: 'exp 14.50 EUR Uber',
      silentToast: true,
    },
    {
      addTransaction: (tx) => {
        added.push(tx);
      },
      accounts,
      defaultCurrency: 'EUR',
      dedupeStore: store,
    },
  );
  assert.equal(retryId.status, 'duplicate');
  assert.equal(retryId.duplicateReason, 'id');

  // 3. Matching email receipt arrives 4 minutes later via Todoist -> skipped by cross-source fuzzy dedupe
  const emailDup = await ingestCapture(
    {
      id: 'todoist:998877',
      channel: 'todoist',
      kind: 'text',
      rawText: JSON.stringify({
        source: 'email',
        from: '"Uber Receipts" <noreply@uber.com>',
        subject: 'Your receipt from Uber',
        body: 'Total paid: €14.50',
        date: '2026-12-05T14:24:00.000Z',
      }),
      silentToast: true,
    },
    {
      addTransaction: (tx) => {
        added.push(tx);
      },
      accounts,
      defaultCurrency: 'EUR',
      dedupeStore: store,
    },
  );
  assert.equal(emailDup.status, 'duplicate');
  assert.equal(emailDup.duplicateReason, 'fuzzy');
  assert.equal(added.length, 1);
  assert.equal(normalizeMerchantKey('Uber *Trip •••• 1234'), 'uber trip');
});

test('parseTaskPayload handles Siri voice JSON wrapper and phone folder captures', () => {
  const accounts: Account[] = [
    { id: 'acc-cash', name: 'Cash', currency: 'CHF', balance: 200 },
    { id: 'acc-rev', name: 'Revolut', currency: 'EUR', balance: 500 },
  ];

  const siri = parseTaskPayload(
    JSON.stringify({
      source_os: 'ios',
      source: 'siri',
      text: 'exp 12.50 CHF coffee',
      date: '2026-12-05T09:15:00Z',
    }),
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(siri);
  assert.equal(siri.amount, 12.5);
  assert.equal(siri.currency, 'CHF');
  assert.equal(siri.description, 'coffee');
  assert.equal(siri.date, '2026-12-05');
  assert.equal(siri.timestamp, '2026-12-05T09:15:00.000Z');

  const phoneExport = parseTaskPayload(
    JSON.stringify({
      source: 'phone',
      text: '45 EUR dinner',
      card: 'Revolut',
      date: '2026-12-05T20:00:00Z',
    }),
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(phoneExport);
  assert.equal(phoneExport.amount, 45);
  assert.equal(phoneExport.currency, 'EUR');
  assert.equal(phoneExport.matchedAccount?.id, 'acc-rev');
});

test('vaultFolderSync classifies inbox filenames safely and splits JSONL / JSON arrays', () => {
  assert.equal(classifyInboxFilename('apple-pay.jsonl'), 'jsonl');
  assert.equal(classifyInboxFilename('capture.json'), 'json');
  assert.equal(classifyInboxFilename('receipt.eml'), 'email');
  assert.equal(classifyInboxFilename('photo.JPG'), 'image');
  assert.equal(classifyInboxFilename('invoice.pdf'), 'pdf');
  assert.equal(classifyInboxFilename('RECEIPT.PDF'), 'pdf');
  assert.equal(classifyInboxFilename('note.txt'), 'text');
  assert.equal(classifyInboxFilename('.DS_Store'), 'ignore');
  assert.equal(classifyInboxFilename('.apple-pay.jsonl.icloud'), 'ignore');
  assert.equal(classifyInboxFilename('sync.tmp'), 'ignore');
  assert.equal(classifyInboxFilename('bad.json.error.txt'), 'ignore');

  const jsonlEntries = splitInboxTextEntries(
    'jsonl',
    '{"amount":"5 CHF","merchant":"Bakery"}\n{"amount":"12 CHF","merchant":"Coop"}\n',
  );
  assert.equal(jsonlEntries.length, 2);
  assert.equal(jsonlEntries[0].kind, 'json');
  assert.equal(jsonlEntries[1].kind, 'json');

  const arrayEntries = splitInboxTextEntries(
    'json',
    JSON.stringify([{ amount: 10, merchant: 'A' }, { amount: 20, merchant: 'B' }]),
  );
  assert.equal(arrayEntries.length, 2);

  const shorthandLines = splitInboxTextEntries('text', 'exp 4.50 coffee\nexp 18.00 lunch');
  assert.equal(shorthandLines.length, 2);
});

test('vaultFolderSync prunes processed/ files older than 5 days and keeps newer or hidden files', async () => {
  assert.equal(
    parseArchivedTimestampMs('2026-12-01T10-30-00_receipt.pdf'),
    Date.parse('2026-12-01T10:30:00Z'),
  );
  assert.equal(parseArchivedTimestampMs('manual-receipt.pdf'), null);

  const nowMs = Date.parse('2026-12-08T12:00:00Z');
  const removed: string[] = [];

  const mockFiles: Array<{ name: string; kind: 'file' | 'directory'; lastModified?: number }> = [
    // Archived 6 days ago (by filename prefix) -> should be deleted
    { name: '2026-12-02T11-59-59_old-receipt.pdf', kind: 'file', lastModified: nowMs },
    // Archived exactly 5 days ago -> should be deleted
    { name: '2026-12-03T12-00-00_boundary.jpg', kind: 'file', lastModified: nowMs },
    // Archived 4 days 23 hours ago -> should be kept
    { name: '2026-12-03T13-00-00_recent.jpg', kind: 'file', lastModified: nowMs },
    // No timestamp prefix, fallback to lastModified (7 days ago) -> should be deleted
    { name: 'manual-old.txt', kind: 'file', lastModified: Date.parse('2026-12-01T00:00:00Z') },
    // No timestamp prefix, fallback to lastModified (2 days ago) -> should be kept
    { name: 'manual-new.txt', kind: 'file', lastModified: Date.parse('2026-12-06T00:00:00Z') },
    // Hidden dotfile -> always ignored
    { name: '.DS_Store', kind: 'file', lastModified: Date.parse('2020-01-01T00:00:00Z') },
    // Subdirectory -> always ignored
    { name: 'subfolder', kind: 'directory' },
  ];

  const mockProcessedDir: FsDirectoryHandle = {
    kind: 'directory',
    name: 'processed',
    async getDirectoryHandle() {
      throw new Error('not used');
    },
    async getFileHandle() {
      throw new Error('not used');
    },
    async removeEntry(name: string) {
      removed.push(name);
    },
    async *entries() {
      for (const item of mockFiles) {
        if (item.kind === 'directory') {
          yield [item.name, { kind: 'directory', name: item.name } as FsDirectoryHandle];
        } else {
          const fileHandle: FsFileHandle = {
            kind: 'file',
            name: item.name,
            async getFile() {
              return { lastModified: item.lastModified ?? 0 } as File;
            },
            async createWritable() {
              throw new Error('not used');
            },
          };
          yield [item.name, fileHandle];
        }
      }
    },
  };

  const pruned = await pruneExpiredProcessedFiles(mockProcessedDir, { nowMs });
  assert.equal(pruned, 3);
  assert.deepEqual(removed.sort(), [
    '2026-12-02T11-59-59_old-receipt.pdf',
    '2026-12-03T12-00-00_boundary.jpg',
    'manual-old.txt',
  ]);
});

test('folder-sync MacroDroid exports, iOS JSONL templates, and zero built-in AI key', () => {
  assert.equal(hasBuiltInAiToken(), false);
  assert.ok(buildIosFolderApplePayTemplate().includes('"source_os":"ios"'));
  assert.ok(buildIosFolderSiriTemplate().includes('"source":"siri"'));

  const payMacro = JSON.parse(buildAndroidFolderMacroDroidTemplateJson('/BudgetTracker/inbox'));
  assert.equal(payMacro.macroExportVersion, 1);
  assert.equal(payMacro.macro.m_actionList[0].m_classType, 'WriteToFileAction');
  assert.equal(payMacro.macro.m_actionList[0].m_append, true);
  assert.equal(payMacro.macro.m_actionList[0].m_filename, 'android-payments.jsonl');

  const emailMacro = JSON.parse(buildAndroidFolderEmailMacroDroidTemplateJson('/BudgetTracker/inbox'));
  assert.equal(emailMacro.macro.m_actionList[0].m_classType, 'WriteToFileAction');
  assert.equal(emailMacro.macro.m_actionList[0].m_filename, 'android-emails.jsonl');
});

test('quickCalc computes top-to-bottom combinations, cascade vs gross %, math expressions, cadence, and muting', () => {
  // 1. Sample scenario: 8000 revenue -> 22% tax (6240 left) -> 2 insurances (350, 520) x 3 rooms (1400, 1950, 2400)
  const sample = createSampleQuickCalcRows();
  const sampleCalc = computeQuickCalc(sample);
  assert.equal(sampleCalc.totalCombinations, 6);
  assert.equal(sampleCalc.outcomes.length, 6);
  assert.equal(sampleCalc.truncated, false);
  assert.equal(sampleCalc.maxGross, 8000);
  // Tax row range should be 6240..6240
  assert.equal(sampleCalc.rowRanges[1].min, 6240);
  assert.equal(sampleCalc.rowRanges[1].max, 6240);
  // First outcome: Basic (350) + Shared (1400) => 6240 - 350 - 1400 = 4490
  assert.equal(sampleCalc.outcomes[0].running, 4490);
  // Last outcome: Full Cover (520) + Loft (2400) => 6240 - 520 - 2400 = 3320
  assert.equal(sampleCalc.outcomes[5].running, 3320);

  // 2. Cascade (% of remaining) vs Gross (% of gross inflow) when expense precedes tax
  const cascadeRows = [
    { id: 'r1', label: 'Rev', kind: 'inflow' as const, pctBase: 'remaining' as const, cadence: 'monthly' as const, options: [{ id: 'o1', name: 'A', expr: '10000' }] },
    { id: 'r2', label: 'Deductible', kind: 'outflow' as const, pctBase: 'remaining' as const, cadence: 'monthly' as const, options: [{ id: 'o2', name: 'A', expr: '2000' }] },
    { id: 'r3', label: 'Tax', kind: 'percent' as const, pctBase: 'remaining' as const, cadence: 'monthly' as const, options: [{ id: 'o3', name: 'A', expr: '20' }] },
  ];
  const cascadeRes = computeQuickCalc(cascadeRows);
  // Remaining before tax is 8000; 20% of 8000 = 1600 -> left 6400
  assert.equal(cascadeRes.outcomes[0].running, 6400);

  const grossRows = cascadeRows.map(r => (r.id === 'r3' ? { ...r, pctBase: 'gross' as const } : r));
  const grossRes = computeQuickCalc(grossRows);
  // Gross is 10000; 20% of 10000 = 2000 -> 8000 - 2000 = 6000
  assert.equal(grossRes.outcomes[0].running, 6000);

  // 3. Inline math parsing & live-typing resilience
  assert.deepEqual(parseQuickCalcExpr('4800/12'), { value: 400, isFormula: true, valid: true });
  assert.deepEqual(parseQuickCalcExpr('22%'), { value: 22, isFormula: false, valid: true });
  const incomplete = parseQuickCalcExpr('4800/');
  assert.equal(incomplete.value, 0);
  assert.equal(incomplete.valid, false);

  // 4. Monthly / Yearly cadence normalization
  const cadenceRows = [
    { id: 'c1', label: 'Salary', kind: 'inflow' as const, pctBase: 'remaining' as const, cadence: 'yearly' as const, options: [{ id: 'co1', name: 'A', expr: '96000' }] },
    { id: 'c2', label: 'Rent', kind: 'outflow' as const, pctBase: 'remaining' as const, cadence: 'monthly' as const, options: [{ id: 'co2', name: 'A', expr: '2000' }] },
    { id: 'c3', label: 'Insurance', kind: 'outflow' as const, pctBase: 'remaining' as const, cadence: 'yearly' as const, options: [{ id: 'co3', name: 'A', expr: '3600' }] },
  ];
  const monthlyNorm = computeQuickCalc(cadenceRows, { cadenceEnabled: true, targetPeriod: 'monthly' });
  // 8000 - 2000 - 300 = 5700/mo
  assert.equal(monthlyNorm.outcomes[0].running, 5700);
  const yearlyNorm = computeQuickCalc(cadenceRows, { cadenceEnabled: true, targetPeriod: 'yearly' });
  // 96000 - 24000 - 3600 = 68400/yr
  assert.equal(yearlyNorm.outcomes[0].running, 68400);

  // 5. Muted alternative reduces active combinations without deleting data
  const mutedSample = sample.map((row, idx) =>
    idx === 3
      ? { ...row, options: row.options.map((opt, oi) => (oi === 2 ? { ...opt, muted: true } : opt)) }
      : row,
  );
  const mutedCalc = computeQuickCalc(mutedSample);
  assert.equal(mutedCalc.totalCombinations, 4);
  assert.equal(mutedCalc.outcomes.length, 4);

  // 6. Smart inline syntax parsing (+8000, -22%, -4800/12, +10%, Swiss apostrophe, mixed layer)
  assert.deepEqual(parseSmartQuickCalcInput("+8'000", 'outflow'), {
    kind: 'inflow', value: 8000, sign: 1, isFormula: false, valid: true, isEmpty: false,
  });
  assert.deepEqual(parseSmartQuickCalcInput('-22%', 'outflow'), {
    kind: 'percent', value: 22, sign: -1, isFormula: false, valid: true, isEmpty: false,
  });
  assert.deepEqual(parseSmartQuickCalcInput('22%', 'outflow'), {
    kind: 'percent', value: 22, sign: -1, isFormula: false, valid: true, isEmpty: false,
  });
  assert.deepEqual(parseSmartQuickCalcInput('-4800/12', 'inflow'), {
    kind: 'outflow', value: 400, sign: -1, isFormula: true, valid: true, isEmpty: false,
  });
  assert.deepEqual(parseSmartQuickCalcInput('500', 'inflow'), {
    kind: 'inflow', value: 500, sign: 1, isFormula: false, valid: true, isEmpty: false,
  });

  // Final range bounds & proportional axis positions on sample (3320..4490)
  assert.equal(sampleCalc.finalMin, 3320);
  assert.equal(sampleCalc.finalMax, 4490);
  assert.equal(sampleCalc.outcomes[0].rangePositionPct, 100);
  assert.equal(sampleCalc.outcomes[5].rangePositionPct, 0);

  // Mixed-type alternatives in same layer (fixed fee -400 vs 10% commission on 5000 = -500)
  const mixedRows = [
    { id: 'm1', label: '', kind: 'inflow' as const, pctBase: 'remaining' as const, cadence: 'monthly' as const, options: [{ id: 'mo1', name: 'Rev', expr: '+5000' }] },
    {
      id: 'm2',
      label: '',
      kind: 'outflow' as const,
      pctBase: 'remaining' as const,
      cadence: 'monthly' as const,
      options: [
        { id: 'mo2a', name: 'Flat Fee', expr: '-400' },
        { id: 'mo2b', name: 'Commission', expr: '-10%' },
      ],
    },
  ];
  const mixedCalc = computeQuickCalc(mixedRows);
  assert.equal(mixedCalc.outcomes[0].running, 4600);
  assert.equal(mixedCalc.outcomes[1].running, 4500);

  // 7. Safety cap truncation & blank starter
  const capped = computeQuickCalc(sample, { maxOutcomes: 3 });
  assert.equal(capped.totalCombinations, 6);
  assert.equal(capped.outcomes.length, 3);
  assert.equal(capped.truncated, true);

  const blank = computeQuickCalc(createBlankQuickCalcRows());
  assert.equal(blank.outcomes.length, 1);
  assert.equal(blank.outcomes[0].running, 0);

  // 8. Multi-tree computation: independent trees merged onto one shared final range with operations listed
  const sampleTrees = createSampleQuickCalcTrees();
  const multi = computeMultiTreeQuickCalc(sampleTrees);
  // Freelance has 6 outcomes (3320..4490) + Salaried has 2 outcomes (6100-1850-240=4010, 6100-1350-240=4510)
  assert.equal(multi.totalCombinations, 8);
  assert.equal(multi.outcomes.length, 8);
  assert.equal(multi.finalMin, 3320);
  assert.equal(multi.finalMax, 4510);

  const salariedShared = multi.outcomes.find(o => o.treeName === 'Salaried' && o.running === 4510);
  assert.ok(salariedShared);
  assert.equal(salariedShared.rangePositionPct, 100);
  assert.deepEqual(salariedShared.operations.map(op => op.expr), ['+6100', '-1350', '-240']);

  const freelanceLoft = multi.outcomes.find(o => o.treeName === 'Freelance' && o.running === 3320);
  assert.ok(freelanceLoft);
  assert.equal(freelanceLoft.rangePositionPct, 0);
  assert.deepEqual(freelanceLoft.operations.map(op => op.expr), ['+8000', '-22%', '-520', '-2400']);

  // Duplicate tree creates distinct IDs while preserving structure
  const dup = duplicateQuickCalcTree(sampleTrees[1]);
  assert.notEqual(dup.id, sampleTrees[1].id);
  assert.notEqual(dup.rows[0].id, sampleTrees[1].rows[0].id);
  assert.notEqual(dup.rows[0].options[0].id, sampleTrees[1].rows[0].options[0].id);

  // In-memory content check
  const initState = createInitialQuickCalcState();
  assert.equal(hasInMemoryQuickCalcContent(initState), false);
  assert.equal(hasInMemoryQuickCalcContent({ ...initState, trees: sampleTrees }), true);
});

test('quickCalc saved computations and flows persist independently with optional custom or random names', () => {
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };

  // Empty & corrupt storage gracefully return an empty library
  assert.deepEqual(loadSavedQuickCalcLibrary(mockStorage), {
    version: 1,
    computations: [],
    flows: [],
  });
  mockStorage.setItem(QUICK_CALC_SAVED_STORAGE_KEY, '{not-valid-json');
  assert.deepEqual(loadSavedQuickCalcLibrary(mockStorage), {
    version: 1,
    computations: [],
    flows: [],
  });
  mem.clear();

  const sampleTrees = createSampleQuickCalcTrees();
  const sampleState = {
    trees: sampleTrees,
    cadenceEnabled: true,
    targetPeriod: 'yearly' as const,
  };

  // Save computation with no name -> generates a non-empty random name
  const savedAuto = saveQuickCalcComputation(sampleState, '', mockStorage);
  assert.ok(savedAuto.saved.name.trim().length > 0);
  assert.equal(savedAuto.library.computations.length, 1);
  assert.equal(savedAuto.saved.state.cadenceEnabled, true);
  assert.equal(savedAuto.saved.state.targetPeriod, 'yearly');
  // Snapshot has fresh IDs and is decoupled from live state
  assert.notEqual(savedAuto.saved.state.trees[0].id, sampleTrees[0].id);

  // Save computation with custom name
  const savedNamed = saveQuickCalcComputation(sampleState, '  Zurich vs Basel  ', mockStorage);
  assert.equal(savedNamed.saved.name, 'Zurich vs Basel');
  assert.equal(savedNamed.library.computations.length, 2);

  // Save flow with custom name and with random default name
  const savedFlowCustom = saveQuickCalcFlow(sampleTrees[0], 'Freelance Base', mockStorage);
  assert.equal(savedFlowCustom.saved.name, 'Freelance Base');
  assert.equal(savedFlowCustom.saved.tree.name, 'Freelance Base');
  assert.notEqual(savedFlowCustom.saved.tree.id, sampleTrees[0].id);

  const savedFlowAuto = saveQuickCalcFlow(sampleTrees[1], undefined, mockStorage);
  assert.ok(savedFlowAuto.saved.name.trim().length > 0);
  assert.equal(savedFlowAuto.library.flows.length, 2);

  // Reloading library returns everything persisted while fresh initial state remains blank
  const reloaded = loadSavedQuickCalcLibrary(mockStorage);
  assert.equal(reloaded.computations.length, 2);
  assert.equal(reloaded.flows.length, 2);
  assert.equal(hasInMemoryQuickCalcContent(createInitialQuickCalcState()), false);

  // Cloning for load produces fresh IDs every time
  const loadedState = cloneQuickCalcStateWithFreshIds(reloaded.computations[0].state);
  assert.notEqual(loadedState.trees[0].id, reloaded.computations[0].state.trees[0].id);
  const loadedTree = cloneQuickCalcTreeWithFreshIds(reloaded.flows[0].tree);
  assert.notEqual(loadedTree.id, reloaded.flows[0].tree.id);

  // Random name generator respects existing names
  const randomName = generateRandomQuickCalcName([savedAuto.saved.name], 'computation');
  assert.notEqual(randomName.toLowerCase(), savedAuto.saved.name.toLowerCase());

  // Delete computation & flow
  const afterDelComp = deleteSavedQuickCalcComputation(savedNamed.saved.id, mockStorage);
  assert.equal(afterDelComp.computations.length, 1);
  assert.equal(afterDelComp.computations[0].id, savedAuto.saved.id);

  const afterDelFlow = deleteSavedQuickCalcFlow(savedFlowCustom.saved.id, mockStorage);
  assert.equal(afterDelFlow.flows.length, 1);
  assert.equal(afterDelFlow.flows[0].id, savedFlowAuto.saved.id);
});

test('buildDesktopMetadata computes visible account balances and excludes hidden accounts from total', () => {
  const accounts: Account[] = [
    { id: 'a1', name: 'UBS', currency: 'CHF', balance: 1200.5, excludeFromProjection: false },
    { id: 'a2', name: 'Cash', currency: 'CHF', balance: 250, excludeFromProjection: false },
    { id: 'a3', name: 'Savings Vault', currency: 'CHF', balance: 9000, excludeFromProjection: true },
  ];

  const meta = buildDesktopMetadata(accounts, 'CHF');
  assert.equal(meta.baseCurrency, 'CHF');
  assert.equal(meta.visibleTotalInBase, 1450.5);
  assert.ok(meta.updatedAt && !Number.isNaN(Date.parse(meta.updatedAt)));
  // Sorted descending by balanceInBase
  assert.equal(meta.accounts[0].id, 'a3');
  assert.equal(meta.accounts[0].excludeFromProjection, true);
  assert.equal(meta.accounts[1].id, 'a1');
  assert.equal(meta.accounts[1].balance, 1200.5);
  assert.equal(meta.accounts[2].id, 'a2');
  assert.equal(meta.accounts[2].balance, 250);
});

test('computeCaptureContentHash distinguishes PDF and audio payloads deterministically', () => {
  const pdfA = computeCaptureContentHash({
    kind: 'file',
    fileMimeType: 'application/pdf',
    fileBase64: 'JVBERi0xLjQgdGVzdA==',
  });
  const pdfASame = computeCaptureContentHash({
    kind: 'file',
    fileMimeType: 'application/pdf',
    fileBase64: 'JVBERi0xLjQgdGVzdA==',
  });
  const audioB = computeCaptureContentHash({
    kind: 'audio',
    fileMimeType: 'audio/webm',
    fileBase64: 'JVBERi0xLjQgdGVzdA==',
  });

  assert.equal(pdfA, pdfASame);
  assert.notEqual(pdfA, audioB);
});

test('parseTaskPayload does not strip letters from merchant names next to amounts', () => {
  const accounts: Account[] = [
    { id: 'acc-cash', name: 'Cash', currency: 'CHF', balance: 200 },
  ];

  const coffee = parseTaskPayload('12.50 coffee', { defaultCurrency: 'CHF', accounts });
  assert.ok(coffee);
  assert.equal(coffee.amount, 12.5);
  assert.equal(coffee.description, 'coffee');

  const coop = parseTaskPayload('45 coop', { defaultCurrency: 'CHF', accounts });
  assert.ok(coop);
  assert.equal(coop.amount, 45);
  assert.equal(coop.description, 'coop');

  const fries = parseTaskPayload('5 fries', { defaultCurrency: 'CHF', accounts });
  assert.ok(fries);
  assert.equal(fries.amount, 5);
  assert.equal(fries.description, 'fries');

  const migros = parseTaskPayload('25.00 Migros', { defaultCurrency: 'CHF', accounts });
  assert.ok(migros);
  assert.equal(migros.amount, 25);
  assert.equal(migros.description, 'Migros');

  const reversed = parseTaskPayload('coffee 12.50', { defaultCurrency: 'CHF', accounts });
  assert.ok(reversed);
  assert.equal(reversed.amount, 12.5);
  assert.equal(reversed.description, 'coffee');

  const withCurrency = parseTaskPayload('45 EUR dinner', { defaultCurrency: 'CHF', accounts });
  assert.ok(withCurrency);
  assert.equal(withCurrency.amount, 45);
  assert.equal(withCurrency.currency, 'EUR');
  assert.equal(withCurrency.description, 'dinner');
});

test('parseOcrReceiptText handles spaced decimals, next-line totals, and multilingual labels', () => {
  const accounts: Account[] = [];

  const nextLineTotal = parseOcrReceiptText(
    'Coop Pronto\nSandwich 7.50\nWater 2.30\nTOTAL\n9 . 80',
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(nextLineTotal);
  assert.equal(nextLineTotal.amount, 9.8);
  assert.equal(nextLineTotal.description, 'Coop Pronto');

  const germanLabel = parseOcrReceiptText(
    'Migros Basel\nZU ZAHLEN 34.20',
    { defaultCurrency: 'CHF', accounts },
  );
  assert.ok(germanLabel);
  assert.equal(germanLabel.amount, 34.2);
  assert.equal(germanLabel.description, 'Migros Basel');
});

test('autoImportPhoneCapture returns structured ack details, flags unparseable items, and honors manualOverride', async () => {
  const accounts: Account[] = [
    { id: 'acc-cash', name: 'Cash', currency: 'CHF', balance: 200 },
  ];
  const added: Array<Omit<Transaction, 'id'> & { id: string }> = [];
  const dedupeStore = createInMemoryDedupeStore();
  let seq = 1;

  const opts = {
    addTransaction: (tx: Omit<Transaction, 'id'>) => {
      const id = `tx-${seq++}`;
      added.push({ ...tx, id });
      return id;
    },
    accounts,
    updateAccount: () => {},
    defaultCurrency: 'CHF' as const,
    dedupeStore,
  };

  // 1. Successful text capture returns structured logged values
  const ok = await autoImportPhoneCapture(
    {
      id: 'cap-ok-1',
      createdAt: '2026-12-07T12:00:00Z',
      kind: 'text',
      text: '12.50 coffee',
      accountHint: 'Cash',
      status: 'pending',
    },
    opts,
  );
  assert.equal(ok.status, 'imported');
  assert.equal(ok.transactionId, 'tx-1');
  assert.equal(ok.amount, 12.5);
  assert.equal(ok.currency, 'CHF');
  assert.equal(ok.description, 'coffee');
  assert.equal(ok.accountName, 'Cash');

  // 2. Unparseable capture returns status='unparseable' (not imported)
  const bad = await autoImportPhoneCapture(
    {
      id: 'cap-bad-1',
      createdAt: '2026-12-07T12:01:00Z',
      kind: 'text',
      text: 'just a note with no price',
      status: 'pending',
    },
    opts,
  );
  assert.equal(bad.status, 'unparseable');
  assert.equal(added.length, 1);

  // 3. Re-submitting with manualOverride registers the exact edited values
  const fixed = await autoImportPhoneCapture(
    {
      id: 'cap-bad-1',
      createdAt: '2026-12-07T12:01:00Z',
      kind: 'image',
      status: 'pending',
      manualOverride: {
        amount: 18.4,
        currency: 'EUR',
        description: 'Pharmacy',
        type: 'expense',
        accountHint: 'Cash',
      },
    },
    opts,
  );
  assert.equal(fixed.status, 'imported');
  assert.equal(fixed.transactionId, 'tx-2');
  assert.equal(fixed.amount, 18.4);
  assert.equal(fixed.currency, 'EUR');
  assert.equal(fixed.description, 'Pharmacy');
  assert.equal(added.length, 2);
});

test('Emergency buffer absorbs sibling estimate overdrafts without double-counting and respects excludeFromEmergency', () => {
  const flightsEst: ProjectItem = {
    id: 'est-flights',
    projectId: 'p-trip',
    description: 'Flights',
    amount: 100,
    currency: 'CHF',
    type: 'expense',
    paid: false,
    isEstimate: true,
  };
  const flightsSub: ProjectItem = {
    id: 'sub-flights-1',
    projectId: 'p-trip',
    parentEstimateId: 'est-flights',
    description: 'Swiss Air',
    amount: 130,
    currency: 'CHF',
    type: 'expense',
    paid: true,
  };
  const emergencyEst: ProjectItem = {
    id: 'est-emergency',
    projectId: 'p-trip',
    description: 'Emergency (10%)',
    amount: 50,
    currency: 'CHF',
    type: 'expense',
    paid: false,
    isEstimate: true,
    isEmergency: true,
  };
  const emergencySub: ProjectItem = {
    id: 'sub-emerg-1',
    projectId: 'p-trip',
    parentEstimateId: 'est-emergency',
    description: 'Bandages',
    amount: 10,
    currency: 'CHF',
    type: 'expense',
    paid: true,
  };

  // 1. Emergency absorbs +30 overdraft from Flights alongside 10 direct expense => 40/50 used, 10 remaining
  const all1 = [flightsEst, flightsSub, emergencyEst, emergencySub];
  const fCalc1 = getEstimateBudgetCalculations(flightsEst, all1, 'CHF');
  const eCalc1 = getEstimateBudgetCalculations(emergencyEst, all1, 'CHF');

  assert.equal(fCalc1.overdraftAmount, 30);
  assert.equal(fCalc1.effectiveAmountCHF, 130);
  assert.equal(eCalc1.absorbedOverdrafts.length, 1);
  assert.equal(eCalc1.absorbedOverdraftSum, 30);
  assert.equal(eCalc1.totalUsedAmount, 40);
  assert.equal(eCalc1.remainingAmount, 10);
  assert.equal(eCalc1.isOverBudget, false);
  // Project total = Flights effective (130) + Emergency effective (10 direct + 10 remaining = 20) = 150 (no double-counting!)
  assert.equal(eCalc1.effectiveAmountCHF, 20);
  assert.equal(fCalc1.effectiveAmountCHF + eCalc1.effectiveAmountCHF, 150);

  // 2. When Flights overdraft exceeds Emergency buffer (160 spent => +60 overdraft, +10 direct => 70/50)
  const flightsSubOver: ProjectItem = { ...flightsSub, amount: 160 };
  const all2 = [flightsEst, flightsSubOver, emergencyEst, emergencySub];
  const fCalc2 = getEstimateBudgetCalculations(flightsEst, all2, 'CHF');
  const eCalc2 = getEstimateBudgetCalculations(emergencyEst, all2, 'CHF');

  assert.equal(eCalc2.totalUsedAmount, 70);
  assert.equal(eCalc2.remainingAmount, 0);
  assert.equal(eCalc2.isOverBudget, true);
  assert.equal(eCalc2.overdraftAmount, 20);
  // Project total = 160 + 10 = 170 (original 150 + 20 buffer excess)
  assert.equal(fCalc2.effectiveAmountCHF + eCalc2.effectiveAmountCHF, 170);

  // 3. Opting out via excludeFromEmergency restores Emergency remaining and stops absorption
  const flightsExcluded: ProjectItem = { ...flightsEst, excludeFromEmergency: true };
  const all3 = [flightsExcluded, flightsSub, emergencyEst, emergencySub];
  const eCalc3 = getEstimateBudgetCalculations(emergencyEst, all3, 'CHF');

  assert.equal(eCalc3.absorbedOverdrafts.length, 0);
  assert.equal(eCalc3.absorbedOverdraftSum, 0);
  assert.equal(eCalc3.totalUsedAmount, 10);
  assert.equal(eCalc3.remainingAmount, 40);
  assert.equal(eCalc3.effectiveAmountCHF, 50);
});

test('buildDesktopMetadata uses explicit currentCashInBase so unlinked transactions stay synced with desktop', () => {
  const accounts: Account[] = [
    { id: 'a1', name: 'Main', currency: 'CHF', balance: 1000, excludeFromProjection: false },
    { id: 'a2', name: 'Savings', currency: 'CHF', balance: 5000, excludeFromProjection: true },
  ];
  // Without explicit currentCashInBase, falls back to visible accounts sum (1000)
  const fallbackMeta = buildDesktopMetadata(accounts, 'CHF');
  assert.equal(fallbackMeta.visibleTotalInBase, 1000);

  // With explicit currentCashInBase (e.g. after a 42.50 unlinked paid expense on desktop), uses 957.50
  const syncedMeta = buildDesktopMetadata(accounts, 'CHF', 957.5);
  assert.equal(syncedMeta.visibleTotalInBase, 957.5);
});

test('ingestCapture ignores orphaned dedupe rows whose transaction was deleted', async () => {
  const dedupeStore = createInMemoryDedupeStore([
    {
      id: 'p2p:old-deleted-cap',
      source: 'p2p',
      contentHash: 'deadbeef00000001',
      amount: 9.1,
      currency: 'EUR',
      date: '2026-12-07',
      merchantNorm: 'autogrill',
      transactionId: 'tx-deleted-1',
      ingestedAt: '2026-12-07T12:00:00.000Z',
    },
  ]);

  const added: Omit<Transaction, 'id'>[] = [];
  const result = await ingestCapture(
    {
      id: 'p2p:new-receipt-cap',
      channel: 'p2p',
      kind: 'text',
      rawText: '9.10 EUR Autogrill',
      createdAt: '2026-12-07T12:05:00.000Z',
      silentToast: true,
    },
    {
      addTransaction: (tx) => {
        added.push(tx);
        return 'tx-new-2';
      },
      accounts: [],
      defaultCurrency: 'CHF',
      // tx-deleted-1 is no longer present in transactions!
      transactions: [],
      dedupeStore,
    },
  );

  assert.equal(result.status, 'imported');
  assert.equal(added.length, 1);
  assert.equal(added[0].amount, 9.1);
  assert.equal(added[0].currency, 'EUR');
});

test('autoImportPhoneCapture with forceLog bypasses duplicate detection', async () => {
  const dedupeStore = createInMemoryDedupeStore();
  const added: Transaction[] = [];

  const opts = {
    addTransaction: (tx: Omit<Transaction, 'id'>) => {
      const id = `tx-${added.length + 1}`;
      added.push({ ...tx, id });
      return id;
    },
    accounts: [],
    updateAccount: () => {},
    defaultCurrency: 'CHF' as const,
    transactions: added,
    dedupeStore,
  };

  // First capture logs normally
  const first = await autoImportPhoneCapture(
    {
      id: 'cap-dup-1',
      createdAt: '2026-12-07T14:00:00.000Z',
      kind: 'text',
      text: '4.50 CHF Coffee',
      status: 'pending',
    },
    opts,
  );
  assert.equal(first.status, 'imported');
  assert.equal(added.length, 1);

  // Second identical capture within 15 minutes is flagged as duplicate
  const second = await autoImportPhoneCapture(
    {
      id: 'cap-dup-2',
      createdAt: '2026-12-07T14:02:00.000Z',
      kind: 'text',
      text: '4.50 CHF Coffee',
      status: 'pending',
    },
    opts,
  );
  assert.equal(second.status, 'duplicate');
  assert.equal(added.length, 1);

  // Retrying with forceLog: true ("Log anyway") bypasses duplicate check and imports it
  const forced = await autoImportPhoneCapture(
    {
      id: 'cap-dup-2',
      createdAt: '2026-12-07T14:02:00.000Z',
      kind: 'text',
      text: '4.50 CHF Coffee',
      status: 'pending',
      forceLog: true,
      manualOverride: {
        amount: 4.5,
        currency: 'CHF',
        description: 'Coffee',
        type: 'expense',
      },
    },
    opts,
  );
  assert.equal(forced.status, 'imported');
  assert.equal(added.length, 2);
});

test('getProjectUnpaidSummary previews unpaid standalone items and sub-items while excluding estimate budgets and ignored entries', () => {
  const items: ProjectItem[] = [
    // Standalone paid (not unpaid, counts in totalActiveCount)
    { id: 'i-paid', projectId: 'p1', description: 'Flight', amount: 600, currency: 'CHF', type: 'expense', paid: true, date: '2026-12-01' },
    // Standalone unpaid expense (dated later)
    { id: 'i-hotel', projectId: 'p1', description: 'Hotel', amount: 400, currency: 'CHF', type: 'expense', paid: false, date: '2026-12-15' },
    // Standalone unpaid revenue (dated sooner)
    { id: 'i-refund', projectId: 'p1', description: 'Friend Split', amount: 150, currency: 'CHF', type: 'revenue', paid: false, date: '2026-12-10' },
    // Ignored unpaid standalone item (excluded completely)
    { id: 'i-ignored', projectId: 'p1', description: 'Optional Tour', amount: 90, currency: 'CHF', type: 'expense', paid: false, ignored: true },
    // Open estimate budget (not counted as an item) with 1 paid sub-item and 1 unpaid sub-item
    { id: 'est-food', projectId: 'p1', description: 'Food', amount: 300, currency: 'CHF', type: 'expense', paid: false, isEstimate: true },
    { id: 'sub-dinner', projectId: 'p1', parentEstimateId: 'est-food', description: 'Dinner', amount: 100, currency: 'CHF', type: 'expense', paid: true },
    { id: 'sub-booking', projectId: 'p1', parentEstimateId: 'est-food', description: 'Sushi Reservation', amount: 50, currency: 'CHF', type: 'expense', paid: false, date: '2026-12-12' },
    // Closed estimate budget (not counted)
    { id: 'est-closed', projectId: 'p1', description: 'Activities', amount: 200, currency: 'CHF', type: 'expense', paid: false, isEstimate: true, closed: true },
    // Ignored estimate and its unpaid sub-item (both excluded)
    { id: 'est-ignored', projectId: 'p1', description: 'Backup', amount: 100, currency: 'CHF', type: 'expense', paid: false, isEstimate: true, ignored: true },
    { id: 'sub-ignored-parent', projectId: 'p1', parentEstimateId: 'est-ignored', description: 'Backup item', amount: 40, currency: 'CHF', type: 'expense', paid: false },
    // Different project item (excluded)
    { id: 'other-proj', projectId: 'p2', description: 'Other', amount: 50, currency: 'CHF', type: 'expense', paid: false },
  ];

  const summary = getProjectUnpaidSummary('p1', items, 'CHF');

  // Active non-estimate items: i-paid, i-hotel, i-refund, sub-dinner, sub-booking = 5
  assert.equal(summary.totalActiveCount, 5);

  // Unpaid entries sorted soonest-first (excluding est-food and est-closed):
  assert.deepEqual(
    summary.unpaidEntries.map(e => e.item.id),
    ['i-refund', 'sub-booking', 'i-hotel'],
  );

  const subEntry = summary.unpaidEntries.find(e => e.item.id === 'sub-booking')!;
  assert.equal(subEntry.parentEstimateName, 'Food');

  // Net unpaid = +150 (refund) - 50 (sub-booking) - 400 (hotel) = -300
  assert.equal(summary.netUnpaidInBase, -300);
});

test('isCaptureBeforeReconciliation compares exact timestamps including same-day reconciliations', () => {
  const reconAt = '2026-12-08T14:00:00.000Z';

  // Earlier on the same day -> before reconciliation (must pause)
  assert.equal(isCaptureBeforeReconciliation('2026-12-08T10:00:00.000Z', reconAt), true);
  // Previous day -> before reconciliation
  assert.equal(isCaptureBeforeReconciliation('2026-12-07T23:59:59.000Z', reconAt), true);
  // Exact same instant -> not before (uploads normally)
  assert.equal(isCaptureBeforeReconciliation('2026-12-08T14:00:00.000Z', reconAt), false);
  // Later on the same day -> after reconciliation (uploads normally)
  assert.equal(isCaptureBeforeReconciliation('2026-12-08T16:00:00.000Z', reconAt), false);
  // Missing/invalid inputs -> safe false
  assert.equal(isCaptureBeforeReconciliation('2026-12-08T10:00:00.000Z', null), false);
  assert.equal(isCaptureBeforeReconciliation(undefined, reconAt), false);
  assert.equal(isCaptureBeforeReconciliation('not-a-date', reconAt), false);
});

test('resolveLatestReconciliationAt combines stored timestamp (0-discrepancy) and adjustment transactions', () => {
  // Zero-discrepancy reconciliation (no adjustment transaction exists)
  assert.equal(
    resolveLatestReconciliationAt('2026-12-08T14:00:00.000Z', [
      { description: 'Coffee', category: 'Food', date: '2026-12-08', createdAt: '2026-12-08T15:00:00.000Z' },
    ]),
    '2026-12-08T14:00:00.000Z',
  );

  // Restored DB has a newer Balance Reconciliation transaction than localStorage
  assert.equal(
    resolveLatestReconciliationAt('2026-12-07T10:00:00.000Z', [
      {
        description: 'Balance Reconciliation',
        category: 'Adjustment',
        date: '2026-12-08',
        createdAt: '2026-12-08T18:30:00.000Z',
      },
    ]),
    '2026-12-08T18:30:00.000Z',
  );

  // Legacy Mise à jour row with only date (no createdAt)
  assert.equal(
    resolveLatestReconciliationAt(null, [
      { description: 'Mise à jour', category: 'Adjustment', date: '2026-12-06' },
    ]),
    '2026-12-06T00:00:00.000Z',
  );

  // No reconciliations at all
  assert.equal(resolveLatestReconciliationAt(null, []), null);
});

test('buildDesktopMetadata includes lastReconciliationAt when present', () => {
  const accounts: Account[] = [{ id: 'a1', name: 'Cash', currency: 'CHF', balance: 100 }];
  const withRecon = buildDesktopMetadata(accounts, 'CHF', 100, '2026-12-08T14:00:00.000Z');
  assert.equal(withRecon.lastReconciliationAt, '2026-12-08T14:00:00.000Z');

  const withoutRecon = buildDesktopMetadata(accounts, 'CHF', 100, null);
  assert.equal(withoutRecon.lastReconciliationAt, undefined);
});

test('autoImportPhoneCapture marks transactions reconciled when importAsReconciled is true and leaves normal captures unreconciled', async () => {
  const added: Array<Omit<Transaction, 'id'>> = [];
  const dedupeStore = createInMemoryDedupeStore();
  const opts = {
    addTransaction: (tx: Omit<Transaction, 'id'>) => {
      added.push(tx);
      return `tx-${added.length}`;
    },
    accounts: [{ id: 'acc-cash', name: 'Cash', currency: 'CHF' as const, balance: 200 }],
    updateAccount: () => {},
    defaultCurrency: 'CHF' as const,
    dedupeStore,
  };

  // Pre-reconciliation capture explicitly uploaded as reconciled history (raw text)
  const pastRes = await autoImportPhoneCapture(
    {
      id: 'cap-past-1',
      createdAt: '2026-12-08T10:00:00.000Z',
      kind: 'text',
      text: '5 CHF Morning Coffee',
      accountHint: 'Cash',
      status: 'pending',
      importAsReconciled: true,
    },
    opts,
  );
  assert.equal(pastRes.status, 'imported');
  assert.equal(pastRes.reconciled, true);
  assert.equal(added[0].reconciled, true);

  // Pre-reconciliation capture with manualOverride also stays reconciled
  const pastManualRes = await autoImportPhoneCapture(
    {
      id: 'cap-past-2',
      createdAt: '2026-12-08T11:00:00.000Z',
      kind: 'text',
      text: 'Lunch',
      status: 'pending',
      importAsReconciled: true,
      manualOverride: {
        amount: 18.5,
        currency: 'CHF',
        description: 'Lunch',
        type: 'expense',
        accountHint: 'Cash',
      },
    },
    opts,
  );
  assert.equal(pastManualRes.status, 'imported');
  assert.equal(pastManualRes.reconciled, true);
  assert.equal(added[1].reconciled, true);

  // Normal post-reconciliation capture remains unreconciled so it updates current cash normally
  const postRes = await autoImportPhoneCapture(
    {
      id: 'cap-post-1',
      createdAt: '2026-12-08T16:00:00.000Z',
      kind: 'text',
      text: '20 CHF Bookshop',
      accountHint: 'Cash',
      status: 'pending',
    },
    opts,
  );
  assert.equal(postRes.status, 'imported');
  assert.equal(postRes.reconciled, undefined);
  assert.equal(added[2].reconciled, undefined);
});

test('getNextRecurringOccurrence and anchorDate cycle reset ("Pay today")', () => {
  const ymd = (d: Date | null) =>
    d
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      : null;

  const baseRule: RecurringTransaction = {
    id: 'rt-gym',
    description: 'Gym',
    amount: 60,
    currency: 'CHF',
    type: 'expense',
    frequency: 'monthly',
    startDate: '2026-10-25',
  };

  const dec10 = new Date(2026, 11, 10);

  // Before paying early, next expected payment is Dec 25
  assert.equal(ymd(getNextRecurringOccurrence(baseRule, [], dec10)), '2026-12-25');

  // Simulate "Pay today" on Dec 10 (15 days before Dec 25 deadline, outside ±7d window):
  // creates paid tx on Dec 10 and sets anchorDate = '2026-12-10'
  const paidTodayTx: Transaction = {
    id: 'tx-gym-dec10',
    description: 'Gym',
    amount: 60,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-10',
    paid: true,
    recurringId: 'rt-gym',
  };
  const resetRule: RecurringTransaction = {
    ...baseRule,
    anchorDate: '2026-12-10',
  };

  // Next expected payment resets from today -> Jan 10, 2027 (Dec 25 is skipped)
  assert.equal(ymd(getNextRecurringOccurrence(resetRule, [paidTodayTx], dec10)), '2027-01-10');

  // Historical occurrences before anchorDate (Oct 25, Nov 25) are preserved
  const pastUnfulfilled = getUnfulfilledRecurringOccurrences(
    resetRule,
    [paidTodayTx],
    new Date(2026, 9, 25),
    new Date(2026, 11, 9),
  ).map(ymd);
  assert.deepEqual(pastUnfulfilled, ['2026-10-25', '2026-11-25']);

  // The next day (Dec 11), Dec 10 is already fulfilled by paidTodayTx and does not duplicate
  const pastAsOfDec11 = getUnfulfilledRecurringOccurrences(
    resetRule,
    [paidTodayTx],
    new Date(2026, 9, 25),
    new Date(2026, 11, 10),
  ).map(ymd);
  assert.deepEqual(pastAsOfDec11, ['2026-10-25', '2026-11-25']);

  // Future-starting rule paid early on Dec 10 resets cleanly to Jan 10
  const futureRule: RecurringTransaction = {
    ...baseRule,
    id: 'rt-future',
    startDate: '2026-12-25',
    anchorDate: '2026-12-10',
  };
  const futurePaidTx: Transaction = { ...paidTodayTx, id: 'tx-future', recurringId: 'rt-future' };
  assert.equal(ymd(getNextRecurringOccurrence(futureRule, [futurePaidTx], dec10)), '2027-01-10');

  // Ended rule returns null once past endDate
  const endedRule: RecurringTransaction = {
    ...resetRule,
    endDate: '2026-12-31',
  };
  assert.equal(getNextRecurringOccurrence(endedRule, [paidTodayTx], dec10), null);
});

test('project-recurring computes open-ended, bounded, project-inherited bounds, grouping, and estimate rollup', () => {
  const refNow = new Date(2026, 11, 10); // 2026-12-10
  const project = {
    id: 'proj-car',
    name: 'Car',
    startDate: '2026-10-01',
  };
  const boundedProject = {
    id: 'proj-trip',
    name: '6-Month Pass',
    startDate: '2026-10-01',
    endDate: '2027-02-28',
  };

  const openEndedRule: RecurringTransaction = {
    id: 'rt-ins',
    description: 'Car Insurance',
    amount: 100,
    currency: 'CHF',
    type: 'expense',
    frequency: 'monthly',
    startDate: '2026-10-15',
    projectId: 'proj-car',
  };

  const boundedRule: RecurringTransaction = {
    id: 'rt-installment',
    description: 'Phone Installment',
    amount: 50,
    currency: 'CHF',
    type: 'expense',
    frequency: 'monthly',
    startDate: '2026-10-15',
    endDate: '2027-02-20',
    projectId: 'proj-car',
    estimateBudgetId: 'est-tech',
  };

  const projectBoundedRule: RecurringTransaction = {
    id: 'rt-pass',
    description: 'Transit Pass',
    amount: 80,
    currency: 'CHF',
    type: 'expense',
    frequency: 'monthly',
    startDate: '2026-11-15',
    projectId: 'proj-trip',
  };

  const txs: Transaction[] = [
    {
      id: 'tx-ins-1',
      description: 'Car Insurance',
      amount: 100,
      currency: 'CHF',
      type: 'expense',
      date: '2026-10-15',
      paid: true,
      projectId: 'proj-car',
      recurringId: 'rt-ins',
    },
    {
      id: 'tx-ins-2',
      description: 'Car Insurance',
      amount: 100,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-15',
      paid: true,
      projectId: 'proj-car',
      recurringId: 'rt-ins',
    },
    {
      id: 'tx-inst-1',
      description: 'Phone Installment',
      amount: 50,
      currency: 'CHF',
      type: 'expense',
      date: '2026-10-15',
      paid: true,
      projectId: 'proj-car',
      estimateBudgetId: 'est-tech',
      recurringId: 'rt-installment',
    },
    {
      id: 'tx-inst-2',
      description: 'Phone Installment',
      amount: 50,
      currency: 'CHF',
      type: 'expense',
      date: '2026-11-15',
      paid: true,
      projectId: 'proj-car',
      estimateBudgetId: 'est-tech',
      recurringId: 'rt-installment',
    },
  ];

  const items: ProjectItem[] = [
    {
      id: 'pi-ins-1',
      projectId: 'proj-car',
      description: 'Car Insurance',
      amount: 100,
      currency: 'CHF',
      type: 'expense',
      paid: true,
      paidDate: '2026-10-15',
      date: '2026-10-15',
      linkedTransactionId: 'tx-ins-1',
    },
    {
      id: 'pi-ins-2',
      projectId: 'proj-car',
      description: 'Car Insurance',
      amount: 100,
      currency: 'CHF',
      type: 'expense',
      paid: true,
      paidDate: '2026-11-15',
      date: '2026-11-15',
      linkedTransactionId: 'tx-ins-2',
    },
    {
      id: 'pi-oneoff',
      projectId: 'proj-car',
      description: 'Winter Tires',
      amount: 400,
      currency: 'CHF',
      type: 'expense',
      paid: false,
    },
    {
      id: 'est-tech',
      projectId: 'proj-car',
      description: 'Tech Budget',
      amount: 300,
      currency: 'CHF',
      type: 'expense',
      paid: false,
      isEstimate: true,
    },
    {
      id: 'pi-inst-1',
      projectId: 'proj-car',
      parentEstimateId: 'est-tech',
      description: 'Phone Installment',
      amount: 50,
      currency: 'CHF',
      type: 'expense',
      paid: true,
      paidDate: '2026-10-15',
      date: '2026-10-15',
      linkedTransactionId: 'tx-inst-1',
    },
    {
      id: 'pi-inst-2',
      projectId: 'proj-car',
      parentEstimateId: 'est-tech',
      description: 'Phone Installment',
      amount: 50,
      currency: 'CHF',
      type: 'expense',
      paid: true,
      paidDate: '2026-11-15',
      date: '2026-11-15',
      linkedTransactionId: 'tx-inst-2',
    },
  ];

  // 1. Open-ended rule: counts paid-so-far only, no unpaid remainder
  const openSummary = getProjectRecurringSummary(openEndedRule, project, items, txs, 'CHF', refNow);
  assert.equal(openSummary.isBounded, false);
  assert.equal(openSummary.paidCount, 2);
  assert.equal(openSummary.paidAmountBase, 200);
  assert.equal(openSummary.remainingCount, 0);
  assert.equal(openSummary.remainingAmountBase, 0);
  assert.equal(openSummary.plannedTotalCount, null);
  assert.equal(openSummary.plannedTotalBase, 200);

  // 2. Bounded rule (via rt.endDate): 2 paid (Oct, Nov) + 3 remaining (Dec 15, Jan 15, Feb 15) = 5 total
  const boundedSummary = getProjectRecurringSummary(boundedRule, project, items, txs, 'CHF', refNow);
  assert.equal(boundedSummary.isBounded, true);
  assert.equal(boundedSummary.endDateSource, 'rule');
  assert.equal(boundedSummary.paidCount, 2);
  assert.equal(boundedSummary.remainingCount, 3);
  assert.equal(boundedSummary.plannedTotalCount, 5);
  assert.equal(boundedSummary.paidAmountBase, 100);
  assert.equal(boundedSummary.remainingAmountBase, 150);
  assert.equal(boundedSummary.plannedTotalBase, 250);

  // 3. Rule inheriting project.endDate: Dec 15, Jan 15, Feb 15 -> 3 remaining
  const inheritedSummary = getProjectRecurringSummary(projectBoundedRule, boundedProject, [], [], 'CHF', refNow);
  assert.equal(inheritedSummary.isBounded, true);
  assert.equal(inheritedSummary.endDateSource, 'project');
  assert.equal(inheritedSummary.paidCount, 0);
  assert.equal(inheritedSummary.remainingCount, 3);
  assert.equal(inheritedSummary.plannedTotalBase, 240);

  // 4. Grouping deduplication returns only recurring-linked ProjectItems, leaving one-offs untouched
  const grouped = getRecurringGroupedProjectItemIds('proj-car', items, txs, [openEndedRule, boundedRule]);
  assert.deepEqual(Array.from(grouped).sort(), ['pi-ins-1', 'pi-ins-2', 'pi-inst-1', 'pi-inst-2']);
  assert.equal(grouped.has('pi-oneoff'), false);

  // 5. Estimate rollup with recurringContext folds nested recurring paid + bounded remaining into estimate progress
  const estItem = items.find(i => i.id === 'est-tech')!;
  const estCalc = getEstimateBudgetCalculations(estItem, items, 'CHF', {
    project,
    recurringTransactions: [openEndedRule, boundedRule],
    transactions: txs,
    now: refNow,
  });
  assert.equal(estCalc.subItems.length, 0); // recurring payments grouped, not duplicated
  assert.equal(estCalc.nestedRecurringSummaries.length, 1);
  assert.equal(estCalc.paidSubItemsSum, 100);
  assert.equal(estCalc.unpaidSubItemsSum, 150);
  assert.equal(estCalc.subItemsSum, 250);
  assert.equal(estCalc.remainingAmount, 50); // 300 - 250
});

test('MacroDroid expanded big_text, multi-line JSONL recovery, and Read Screen (OCR) macros', () => {
  const accounts: Account[] = [{ id: 'acc-rev', name: 'Revolut', currency: 'CHF', balance: 500 }];

  // 1. Expanded notification text (`big_text`) supplies amount when `[notification]` is truncated
  const expandedPayload = JSON.stringify({
    source_os: 'android',
    app: 'Revolut',
    title: 'Card payment',
    notification: 'You paid...',
    big_text: 'You paid CHF 18.40 at Migros Zurich',
  });
  const parsedExpanded = parseTaskPayload(expandedPayload, { defaultCurrency: 'CHF', accounts });
  assert.ok(parsedExpanded);
  assert.equal(parsedExpanded.amount, 18.4);
  assert.equal(parsedExpanded.currency, 'CHF');
  assert.equal(parsedExpanded.matchedAccount?.id, 'acc-rev');

  // 2. Unsubstituted `[not_text_big]` token is ignored cleanly
  const unsubPayload = JSON.stringify({
    source_os: 'android',
    app: 'Google Wallet',
    title: 'Coop Pronto',
    notification: 'CHF 6.90 with Revolut',
    big_text: '[not_text_big]',
  });
  const parsedUnsub = parseTaskPayload(unsubPayload, { defaultCurrency: 'CHF', accounts });
  assert.ok(parsedUnsub);
  assert.equal(parsedUnsub.amount, 6.9);
  assert.ok(!parsedUnsub.description.includes('not_text_big'));

  // 3. Multi-line JSONL from MacroDroid notification with embedded newline coalesces and parses
  const multilineJsonl =
    '{"source_os":"android","app":"Gmail","source":"email","subject":"Receipt from Uber",\n"body":"Total paid EUR 24.50"}\n';
  const split = splitInboxTextEntries('jsonl', multilineJsonl);
  assert.equal(split.length, 1);
  const parsedMultiline = parseTaskPayload(split[0].rawText, { defaultCurrency: 'CHF', accounts });
  assert.ok(parsedMultiline);
  assert.equal(parsedMultiline.amount, 24.5);
  assert.equal(parsedMultiline.currency, 'EUR');

  // 4. Structured Read Screen (OCR) plain-text file parses date + screen body
  const screenTxt = [
    'source: screen',
    'source_os: android',
    'date: 2026-12-10T14:25:00',
    'body: Order confirmed at Galaxus Total CHF 89.90',
  ].join('\n');
  const parsedScreen = parseTaskPayload(screenTxt, { defaultCurrency: 'CHF', accounts });
  assert.ok(parsedScreen);
  assert.equal(parsedScreen.amount, 89.9);
  assert.equal(parsedScreen.currency, 'CHF');
  assert.equal(parsedScreen.date, '2026-12-10');

  // 5. Read Screen (OCR) MacroDroid 5.x .macro exports emit valid Gson structure
  const folderScreen = JSON.parse(buildAndroidFolderScreenMacroDroidTemplateJson('/BudgetTracker/inbox'));
  assert.equal(folderScreen.macroExportVersion, 1);
  assert.equal(folderScreen.macro.m_triggerList[0].m_classType, 'QuickSettingsTileTrigger');
  assert.equal(folderScreen.macro.m_actionList[0].m_classType, 'PauseAction');
  assert.equal(folderScreen.macro.m_actionList[1].m_classType, 'ReadScreenContentsAction');
  assert.equal(folderScreen.macro.m_actionList[2].m_classType, 'WriteToFileAction');
  assert.equal(folderScreen.macro.m_actionList[2].m_append, false);

  const todoistScreen = JSON.parse(buildAndroidTodoistScreenMacroDroidTemplateJson('tok_abc', 'proj_xyz'));
  assert.equal(todoistScreen.macroExportVersion, 1);
  assert.equal(todoistScreen.macro.m_triggerList[0].m_classType, 'QuickSettingsTileTrigger');
  assert.equal(todoistScreen.macro.m_actionList[1].m_classType, 'ReadScreenContentsAction');
  assert.equal(todoistScreen.macro.m_actionList[2].m_classType, 'HttpRequestAction');
  assert.equal(todoistScreen.macro.m_actionList[2].requestConfig.headerParams[0].paramValue, 'Bearer tok_abc');

  // 6. Notification macros set m_ignoreCase and include big_text
  const emailMacro = JSON.parse(buildAndroidEmailMacroDroidTemplateJson('tok_abc', 'proj_xyz'));
  assert.equal(emailMacro.macro.m_triggerList[0].m_ignoreCase, true);
  assert.ok(emailMacro.macro.m_actionList[0].requestConfig.contentBodyText.includes('[not_text_big]'));
});

test('resolveCompanionEnvelope unwraps Android notification and PDF+note captures and buildVaultMeta includes balances', async () => {
  const accounts: Account[] = [
    { id: 'acc-rev', name: 'Revolut', currency: 'EUR', balance: 412.5 },
    { id: 'acc-ubs', name: 'UBS', currency: 'CHF', balance: 2500 },
    { id: 'acc-hid', name: 'Savings', currency: 'CHF', balance: 9000, excludeFromProjection: true },
  ];

  // 1. VaultMeta carries live account balances & visibleTotalInBase for Android companion
  const meta = buildVaultMeta({
    accounts,
    baseCurrency: 'CHF',
    currentCashInBase: 2885.25,
    lastReconciliationAt: '2026-12-16T10:00:00.000Z',
  });
  assert.equal(meta.schemaVersion, 2);
  assert.equal(meta.baseCurrency, 'CHF');
  assert.equal(meta.visibleTotalInBase, 2885.25);
  assert.equal(meta.lastReconciliationAt, '2026-12-16T10:00:00.000Z');
  assert.equal(meta.accounts.find((a) => a.id === 'acc-rev')?.balance, 412.5);
  assert.equal(meta.accounts.find((a) => a.id === 'acc-hid')?.excludeFromProjection, true);

  // 2. Android notification envelope with per-app accountHint unwraps and ingests cleanly
  const notifEnvelopeJson = JSON.stringify({
    capture_envelope: 1,
    id: 'and_notif_1',
    createdAt: '2026-12-16T14:00:00.000Z',
    kind: 'notification',
    accountHint: 'Revolut',
    notification: {
      source_os: 'android',
      app: 'Google Wallet',
      title: 'Migros Zurich',
      notification: 'CHF 14.80 paid with contactless',
    },
  });
  const unwrappedNotif = resolveCompanionEnvelope(notifEnvelopeJson, {
    id: 'gdrive:file1',
    channel: 'gdrive',
    createdAt: '2026-12-16T14:00:05.000Z',
  });
  assert.ok(unwrappedNotif);
  assert.equal(unwrappedNotif.id, 'and_notif_1');
  assert.equal(unwrappedNotif.accountHint, 'Revolut');

  const added: Array<Omit<Transaction, 'id'>> = [];
  const dedupeStore = createInMemoryDedupeStore();
  const notifRes = await ingestCapture(unwrappedNotif, {
    addTransaction: (tx) => {
      added.push(tx);
      return `tx-${added.length}`;
    },
    accounts,
    defaultCurrency: 'CHF',
    dedupeStore,
  });
  assert.equal(notifRes.status, 'imported');
  assert.equal(added[0].amount, 14.8);
  assert.equal(added[0].currency, 'CHF');
  assert.equal(added[0].accountId, 'acc-rev');

  // 3. Shared PDF envelope with noteText parses offline even without a Gemini AI key
  const pdfEnvelopeJson = JSON.stringify({
    capture_envelope: 1,
    id: 'and_pdf_1',
    createdAt: '2026-12-16T14:15:00.000Z',
    kind: 'file',
    accountHint: 'UBS',
    noteText: '48.90 CHF electricity bill',
    fileBase64: 'JVBERi0xLjQ=',
    fileMimeType: 'application/pdf',
    fileName: 'electric-dec.pdf',
  });
  const unwrappedPdf = resolveCompanionEnvelope(pdfEnvelopeJson, {
    id: 'gdrive:file2',
    channel: 'gdrive',
    createdAt: '2026-12-16T14:15:05.000Z',
  });
  assert.ok(unwrappedPdf);
  const pdfRes = await ingestCapture(
    { ...unwrappedPdf, aiToken: '' },
    {
      addTransaction: (tx) => {
        added.push(tx);
        return `tx-${added.length}`;
      },
      accounts,
      defaultCurrency: 'CHF',
      dedupeStore,
    },
  );
  assert.equal(pdfRes.status, 'imported');
  assert.equal(added[1].amount, 48.9);
  assert.equal(added[1].currency, 'CHF');
  assert.equal(added[1].accountId, 'acc-ubs');
});

test('Unified pairing QR URL round-trips vaultId, mode, desktopLabel, and folderName', () => {
  const url = buildPairingQrUrl({
    vaultId: 'vlt_abc1234567890def',
    mode: 'icloud',
    desktopLabel: 'Work MacBook',
    folderName: 'Budget Tracker',
  });
  assert.ok(url.startsWith('budgettracker://pair?'));
  const parsed = parsePairingQrUrl(url);
  assert.deepEqual(parsed, {
    version: 1,
    vaultId: 'vlt_abc1234567890def',
    mode: 'icloud',
    desktopLabel: 'Work MacBook',
    folderName: 'Budget Tracker',
  });
  assert.equal(parsePairingQrUrl('https://example.com'), null);
  assert.equal(parsePairingQrUrl('budgettracker://pair?id=vlt_1&mode=dropbox'), null);
});

test('extractEnvelopeVaultId extracts vaultId from companion envelopes and ignores legacy ones', () => {
  const withVault = JSON.stringify({
    capture_envelope: 1,
    id: 'ios_123',
    vaultId: 'vlt_999',
    kind: 'text',
    text: '12 coffee',
  });
  assert.equal(extractEnvelopeVaultId(withVault), 'vlt_999');

  const legacy = JSON.stringify({
    capture_envelope: 1,
    id: 'and_456',
    kind: 'text',
    text: '8 tea',
  });
  assert.equal(extractEnvelopeVaultId(legacy), null);
  assert.equal(extractEnvelopeVaultId('plain text line'), null);
});
