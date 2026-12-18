import { evaluateMathExpression, isMathOperation } from './utils';

export type QuickCalcRowKind = 'inflow' | 'outflow' | 'percent';
export type QuickCalcPctBase = 'remaining' | 'gross';
export type QuickCalcCadence = 'monthly' | 'yearly';

export interface QuickCalcOption {
  id: string;
  name: string;
  expr: string;
  muted?: boolean;
  pctBase?: QuickCalcPctBase;
  cadence?: QuickCalcCadence;
}

export interface QuickCalcRow {
  id: string;
  label: string;
  kind: QuickCalcRowKind;
  pctBase: QuickCalcPctBase;
  cadence: QuickCalcCadence;
  muted?: boolean;
  options: QuickCalcOption[];
}

export interface ParsedQuickCalcInput {
  kind: QuickCalcRowKind;
  /** Positive magnitude of the entered number/percentage */
  value: number;
  /** +1 for addition (inflow or +% addition), -1 for deduction (outflow or -% deduction) */
  sign: 1 | -1;
  isFormula: boolean;
  valid: boolean;
  isEmpty: boolean;
}

export interface QuickCalcPick {
  rowId: string;
  rowLabel: string;
  optId: string;
  optName: string;
  isMulti: boolean;
  kind: QuickCalcRowKind;
  delta: number;
  running: number;
}

export interface QuickCalcTraceStep {
  rowId: string;
  optId: string | null;
  kind: QuickCalcRowKind;
  delta: number;
  running: number;
}

export interface QuickCalcOutcome {
  key: string;
  picks: QuickCalcPick[];
  trace: QuickCalcTraceStep[];
  grossInflow: number;
  running: number;
  keptPct: number;
  /** Position 0..100 on the shared final [finalMin, finalMax] range axis */
  rangePositionPct: number;
}

export interface QuickCalcRowRange {
  rowId: string;
  min: number;
  max: number;
  isMuted: boolean;
}

export interface QuickCalcComputation {
  outcomes: QuickCalcOutcome[];
  totalCombinations: number;
  truncated: boolean;
  maxGross: number;
  finalMin: number;
  finalMax: number;
  rowRanges: QuickCalcRowRange[];
}

export interface QuickCalcTree {
  id: string;
  name: string;
  rows: QuickCalcRow[];
}

export interface QuickCalcTreeOutcome extends QuickCalcOutcome {
  /** Globally unique key across all trees: `${treeId}::${outcome.key}` */
  globalKey: string;
  treeId: string;
  treeName: string;
  treeIndex: number;
  /** Ordered list of active operation tokens for compact right-pane display */
  operations: Array<{
    rowId: string;
    optId: string;
    name: string;
    expr: string;
    kind: QuickCalcRowKind;
    delta: number;
  }>;
}

export interface QuickCalcMultiComputation {
  outcomes: QuickCalcTreeOutcome[];
  perTree: Record<string, QuickCalcComputation>;
  totalCombinations: number;
  truncated: boolean;
  finalMin: number;
  finalMax: number;
}

export interface QuickCalcState {
  trees: QuickCalcTree[];
  cadenceEnabled: boolean;
  targetPeriod: QuickCalcCadence;
}

export interface SavedQuickCalcComputation {
  id: string;
  name: string;
  savedAt: string;
  state: QuickCalcState;
}

export interface SavedQuickCalcFlow {
  id: string;
  name: string;
  savedAt: string;
  tree: QuickCalcTree;
}

export interface SavedQuickCalcLibrary {
  version: 1;
  computations: SavedQuickCalcComputation[];
  flows: SavedQuickCalcFlow[];
}

export const QUICK_CALC_SAVED_STORAGE_KEY = 'budgetTracker_quickCalcSaved_v1';

export const MAX_QUICK_CALC_OUTCOMES = 200;

let idCounter = 0;

export function createQuickCalcId(prefix = 'qc'): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

/**
 * Smart inline parser for a single block's value input:
 * - "+8000" or "+4800/12" -> inflow (+value)
 * - "-350" or "-4800/12"  -> outflow (-value)
 * - "-22%" or "22%"       -> percent deduction (-% of remaining/gross)
 * - "+10%"                -> percent addition (+% of remaining/gross)
 * - "8000" (unsigned)     -> uses defaultKind (inflow on first layer, outflow otherwise)
 * Never throws or produces NaN while the user is mid-keystroke.
 */
export function parseSmartQuickCalcInput(
  raw: string,
  defaultKind: QuickCalcRowKind = 'outflow',
): ParsedQuickCalcInput {
  const trimmed = raw.trim().replace(/'/g, '');
  if (!trimmed) {
    return {
      kind: defaultKind,
      value: 0,
      sign: defaultKind === 'inflow' ? 1 : -1,
      isFormula: false,
      valid: true,
      isEmpty: true,
    };
  }

  const isPercentSuffix = trimmed.endsWith('%');
  const withoutPct = isPercentSuffix ? trimmed.slice(0, -1).trim() : trimmed;

  if (!withoutPct) {
    return {
      kind: 'percent',
      value: 0,
      sign: -1,
      isFormula: false,
      valid: false,
      isEmpty: false,
    };
  }

  // Just a lone sign while user is typing (e.g. "+" or "-")
  if (withoutPct === '+' || withoutPct === '-') {
    const k: QuickCalcRowKind = isPercentSuffix
      ? 'percent'
      : withoutPct === '+'
        ? 'inflow'
        : 'outflow';
    return {
      kind: k,
      value: 0,
      sign: withoutPct === '+' ? 1 : -1,
      isFormula: false,
      valid: true,
      isEmpty: false,
    };
  }

  const startsPlus = withoutPct.startsWith('+');
  const startsMinus = withoutPct.startsWith('-');
  const evaluated = evaluateMathExpression(withoutPct);

  if (!Number.isFinite(evaluated)) {
    const inferredKind: QuickCalcRowKind = isPercentSuffix
      ? 'percent'
      : startsPlus
        ? 'inflow'
        : startsMinus
          ? 'outflow'
          : defaultKind;
    return {
      kind: inferredKind,
      value: 0,
      sign: inferredKind === 'inflow' ? 1 : -1,
      isFormula: isMathOperation(withoutPct),
      valid: false,
      isEmpty: false,
    };
  }

  const isFormula = isMathOperation(withoutPct);

  if (isPercentSuffix || defaultKind === 'percent') {
    const sign: 1 | -1 = startsPlus ? 1 : -1;
    return {
      kind: 'percent',
      value: Math.abs(evaluated),
      sign,
      isFormula,
      valid: true,
      isEmpty: false,
    };
  }

  if (startsPlus) {
    return {
      kind: evaluated >= 0 ? 'inflow' : 'outflow',
      value: Math.abs(evaluated),
      sign: evaluated >= 0 ? 1 : -1,
      isFormula,
      valid: true,
      isEmpty: false,
    };
  }

  if (startsMinus || evaluated < 0) {
    return {
      kind: evaluated <= 0 ? 'outflow' : 'inflow',
      value: Math.abs(evaluated),
      sign: evaluated <= 0 ? -1 : 1,
      isFormula,
      valid: true,
      isEmpty: false,
    };
  }

  // Unsigned positive number -> inherit layer default
  return {
    kind: defaultKind,
    value: Math.abs(evaluated),
    sign: defaultKind === 'inflow' ? 1 : -1,
    isFormula,
    valid: true,
    isEmpty: false,
  };
}

/**
 * Legacy helper retained for compatibility with direct expression checks.
 */
export function parseQuickCalcExpr(raw: string): { value: number; isFormula: boolean; valid: boolean } {
  const parsed = parseSmartQuickCalcInput(raw, 'inflow');
  return {
    value: parsed.value,
    isFormula: parsed.isFormula,
    valid: parsed.valid,
  };
}

export function normalizeQuickCalcPeriod(
  amount: number,
  rowCadence: QuickCalcCadence,
  cadenceEnabled: boolean,
  targetPeriod: QuickCalcCadence,
): number {
  if (!cadenceEnabled || rowCadence === targetPeriod) return amount;
  return targetPeriod === 'monthly' ? amount / 12 : amount * 12;
}

/**
 * Computes all active top-to-bottom cashflow combinations, running balances per step,
 * min/max ranges for each layer, and shared final range positions.
 */
export function computeQuickCalc(
  rows: readonly QuickCalcRow[],
  options: {
    cadenceEnabled?: boolean;
    targetPeriod?: QuickCalcCadence;
    maxOutcomes?: number;
  } = {},
): QuickCalcComputation {
  const cadenceEnabled = options.cadenceEnabled ?? false;
  const targetPeriod = options.targetPeriod ?? 'monthly';
  const maxOutcomes = options.maxOutcomes ?? MAX_QUICK_CALC_OUTCOMES;

  let totalCombinations = 1;
  for (const row of rows) {
    if (row.muted) continue;
    const activeOpts = row.options.filter(o => !o.muted);
    const effectiveCount = activeOpts.length > 0 ? activeOpts.length : 1;
    totalCombinations *= effectiveCount;
  }

  let combos: Array<{
    key: string;
    picks: QuickCalcPick[];
    trace: QuickCalcTraceStep[];
    grossInflow: number;
    running: number;
  }> = [
    {
      key: '',
      picks: [],
      trace: [],
      grossInflow: 0,
      running: 0,
    },
  ];

  let truncated = false;

  for (const row of rows) {
    if (row.muted) {
      combos = combos.map(c => ({
        ...c,
        trace: [...c.trace, { rowId: row.id, optId: null, kind: row.kind, delta: 0, running: c.running }],
      }));
      continue;
    }

    const activeOpts = row.options.filter(o => !o.muted);
    if (activeOpts.length === 0) {
      combos = combos.map(c => ({
        ...c,
        trace: [...c.trace, { rowId: row.id, optId: null, kind: row.kind, delta: 0, running: c.running }],
      }));
      continue;
    }

    const isMulti = activeOpts.length > 1;
    const nextCombos: typeof combos = [];

    outer: for (const c of combos) {
      for (const opt of activeOpts) {
        if (nextCombos.length >= maxOutcomes) {
          truncated = true;
          break outer;
        }

        const parsed = parseSmartQuickCalcInput(opt.expr, row.kind);
        const effCadence = opt.cadence ?? row.cadence;
        const effPctBase = opt.pctBase ?? row.pctBase;
        let delta = 0;
        let grossInflow = c.grossInflow;
        let running = c.running;

        if (parsed.kind === 'inflow') {
          delta = normalizeQuickCalcPeriod(parsed.value, effCadence, cadenceEnabled, targetPeriod);
          grossInflow += delta;
          running += delta;
        } else if (parsed.kind === 'outflow') {
          delta = -normalizeQuickCalcPeriod(parsed.value, effCadence, cadenceEnabled, targetPeriod);
          running += delta;
        } else {
          const basis = effPctBase === 'gross' ? grossInflow : Math.max(0, running);
          delta = parsed.sign * (basis * (parsed.value / 100));
          if (parsed.sign > 0) {
            grossInflow += delta;
          }
          running += delta;
        }

        const key = c.key ? `${c.key}|${opt.id}` : opt.id;
        const displayName = opt.name.trim() || row.label.trim() || opt.expr.trim() || 'Option';
        nextCombos.push({
          key,
          picks: [
            ...c.picks,
            {
              rowId: row.id,
              rowLabel: row.label.trim(),
              optId: opt.id,
              optName: displayName,
              isMulti,
              kind: parsed.kind,
              delta,
              running,
            },
          ],
          trace: [...c.trace, { rowId: row.id, optId: opt.id, kind: parsed.kind, delta, running }],
          grossInflow,
          running,
        });
      }
    }

    combos = nextCombos;
  }

  const finalMin = combos.reduce((acc, c) => Math.min(acc, c.running), Infinity);
  const finalMax = combos.reduce((acc, c) => Math.max(acc, c.running), -Infinity);
  const safeFinalMin = Number.isFinite(finalMin) ? finalMin : 0;
  const safeFinalMax = Number.isFinite(finalMax) ? finalMax : 0;
  const span = safeFinalMax - safeFinalMin;

  const outcomes: QuickCalcOutcome[] = combos.map(c => ({
    ...c,
    keptPct: c.grossInflow > 0 ? (c.running / c.grossInflow) * 100 : 0,
    rangePositionPct: span > 0.001 ? ((c.running - safeFinalMin) / span) * 100 : 50,
  }));

  const maxGross = outcomes.reduce((acc, o) => Math.max(acc, o.grossInflow), 0);

  const rowRanges: QuickCalcRowRange[] = rows.map((row, idx) => {
    if (outcomes.length === 0) {
      return { rowId: row.id, min: 0, max: 0, isMuted: Boolean(row.muted) };
    }
    let min = Infinity;
    let max = -Infinity;
    for (const o of outcomes) {
      const val = o.trace[idx]?.running ?? 0;
      if (val < min) min = val;
      if (val > max) max = val;
    }
    return {
      rowId: row.id,
      min: Number.isFinite(min) ? min : 0,
      max: Number.isFinite(max) ? max : 0,
      isMuted: Boolean(row.muted),
    };
  });

  return {
    outcomes,
    totalCombinations,
    truncated,
    maxGross,
    finalMin: safeFinalMin,
    finalMax: safeFinalMax,
    rowRanges,
  };
}

/**
 * Computes multiple independent top-to-bottom trees and merges all outcomes onto
 * one shared final range axis (`finalMin` .. `finalMax`) with per-outcome operation lists.
 */
export function computeMultiTreeQuickCalc(
  trees: readonly QuickCalcTree[],
  options: {
    cadenceEnabled?: boolean;
    targetPeriod?: QuickCalcCadence;
    maxOutcomesPerTree?: number;
  } = {},
): QuickCalcMultiComputation {
  const perTree: Record<string, QuickCalcComputation> = {};
  const rawOutcomes: QuickCalcTreeOutcome[] = [];
  let totalCombinations = 0;
  let truncated = false;

  trees.forEach((tree, treeIndex) => {
    const calc = computeQuickCalc(tree.rows, {
      cadenceEnabled: options.cadenceEnabled,
      targetPeriod: options.targetPeriod,
      maxOutcomes: options.maxOutcomesPerTree ?? MAX_QUICK_CALC_OUTCOMES,
    });
    perTree[tree.id] = calc;
    totalCombinations += calc.totalCombinations;
    if (calc.truncated) truncated = true;

    // Build quick lookup from optId -> expr for clean operation listing
    const optExprMap = new Map<string, string>();
    for (const row of tree.rows) {
      for (const opt of row.options) {
        optExprMap.set(opt.id, opt.expr.trim());
      }
    }

    const fallbackTreeName = `Scenario ${String.fromCharCode(65 + (treeIndex % 26))}`;
    const treeName = tree.name.trim() || fallbackTreeName;

    for (const outcome of calc.outcomes) {
      const operations = outcome.picks
        .map(p => ({
          rowId: p.rowId,
          optId: p.optId,
          name: p.optName,
          expr: optExprMap.get(p.optId) ?? '',
          kind: p.kind,
          delta: p.delta,
        }))
        .filter(op => op.expr !== '');

      rawOutcomes.push({
        ...outcome,
        globalKey: `${tree.id}::${outcome.key}`,
        treeId: tree.id,
        treeName,
        treeIndex,
        operations,
      });
    }
  });

  const finalMin = rawOutcomes.reduce((acc, o) => Math.min(acc, o.running), Infinity);
  const finalMax = rawOutcomes.reduce((acc, o) => Math.max(acc, o.running), -Infinity);
  const safeFinalMin = Number.isFinite(finalMin) ? finalMin : 0;
  const safeFinalMax = Number.isFinite(finalMax) ? finalMax : 0;
  const span = safeFinalMax - safeFinalMin;

  const outcomes: QuickCalcTreeOutcome[] = rawOutcomes.map(o => ({
    ...o,
    rangePositionPct: span > 0.001 ? ((o.running - safeFinalMin) / span) * 100 : 50,
  }));

  return {
    outcomes,
    perTree,
    totalCombinations,
    truncated,
    finalMin: safeFinalMin,
    finalMax: safeFinalMax,
  };
}

/**
 * Blank starter state: a single empty Inflow block ready for immediate typing.
 */
export function createBlankQuickCalcRows(): QuickCalcRow[] {
  return [
    {
      id: createQuickCalcId('row'),
      label: '',
      kind: 'inflow',
      pctBase: 'remaining',
      cadence: 'monthly',
      options: [{ id: createQuickCalcId('opt'), name: '', expr: '' }],
    },
  ];
}

export function createBlankQuickCalcTree(index = 0): QuickCalcTree {
  return {
    id: createQuickCalcId('tree'),
    name: `Scenario ${String.fromCharCode(65 + (index % 26))}`,
    rows: createBlankQuickCalcRows(),
  };
}

export function duplicateQuickCalcTree(source: QuickCalcTree): QuickCalcTree {
  return {
    id: createQuickCalcId('tree'),
    name: `${source.name.trim() || 'Scenario'} (Copy)`,
    rows: source.rows.map(row => ({
      ...row,
      id: createQuickCalcId('row'),
      options: row.options.map(opt => ({
        ...opt,
        id: createQuickCalcId('opt'),
      })),
    })),
  };
}

export function createInitialQuickCalcState(): QuickCalcState {
  return {
    trees: [createBlankQuickCalcTree(0)],
    cadenceEnabled: false,
    targetPeriod: 'monthly',
  };
}

// Pure in-memory session scratchpad: never touches SQLite, localStorage, or sessionStorage.
// Survives switching views inside the app and wipes completely on page reload or Reset.
let inMemoryQuickCalcState: QuickCalcState | null = null;

export function getInMemoryQuickCalcState(): QuickCalcState {
  if (!inMemoryQuickCalcState) {
    inMemoryQuickCalcState = createInitialQuickCalcState();
  }
  return inMemoryQuickCalcState;
}

export function setInMemoryQuickCalcState(next: QuickCalcState): void {
  inMemoryQuickCalcState = next;
}

export function hasInMemoryQuickCalcContent(state: QuickCalcState): boolean {
  if (state.trees.length > 1) return true;
  return state.trees.some(tree =>
    tree.rows.some(
      r =>
        r.label.trim() !== '' ||
        r.options.some(o => o.name.trim() !== '' || o.expr.trim() !== ''),
    ),
  );
}

/**
 * Optional quick-fill sample illustrating revenue, tax %, insurance alternatives, and room alternatives.
 */
export function createSampleQuickCalcRows(): QuickCalcRow[] {
  return [
    {
      id: createQuickCalcId('row'),
      label: '',
      kind: 'inflow',
      pctBase: 'remaining',
      cadence: 'monthly',
      options: [{ id: createQuickCalcId('opt'), name: 'Ideal Revenue', expr: '+8000' }],
    },
    {
      id: createQuickCalcId('row'),
      label: '',
      kind: 'percent',
      pctBase: 'remaining',
      cadence: 'monthly',
      options: [{ id: createQuickCalcId('opt'), name: 'Tax', expr: '-22%' }],
    },
    {
      id: createQuickCalcId('row'),
      label: '',
      kind: 'outflow',
      pctBase: 'remaining',
      cadence: 'monthly',
      options: [
        { id: createQuickCalcId('opt'), name: 'Basic Ins.', expr: '-350' },
        { id: createQuickCalcId('opt'), name: 'Full Ins.', expr: '-520' },
      ],
    },
    {
      id: createQuickCalcId('row'),
      label: '',
      kind: 'outflow',
      pctBase: 'remaining',
      cadence: 'monthly',
      options: [
        { id: createQuickCalcId('opt'), name: 'Shared Room', expr: '-1400' },
        { id: createQuickCalcId('opt'), name: 'Studio', expr: '-1950' },
        { id: createQuickCalcId('opt'), name: 'Loft', expr: '-2400' },
      ],
    },
  ];
}

/**
 * Two contrasting sample trees landing in the same final range to demonstrate multi-tree comparison.
 */
export function createSampleQuickCalcTrees(): QuickCalcTree[] {
  return [
    {
      id: createQuickCalcId('tree'),
      name: 'Freelance',
      rows: createSampleQuickCalcRows(),
    },
    {
      id: createQuickCalcId('tree'),
      name: 'Salaried',
      rows: [
        {
          id: createQuickCalcId('row'),
          label: '',
          kind: 'inflow',
          pctBase: 'remaining',
          cadence: 'monthly',
          options: [{ id: createQuickCalcId('opt'), name: 'Net Salary', expr: '+6100' }],
        },
        {
          id: createQuickCalcId('row'),
          label: '',
          kind: 'outflow',
          pctBase: 'remaining',
          cadence: 'monthly',
          options: [
            { id: createQuickCalcId('opt'), name: 'Studio', expr: '-1850' },
            { id: createQuickCalcId('opt'), name: 'Shared', expr: '-1350' },
          ],
        },
        {
          id: createQuickCalcId('row'),
          label: '',
          kind: 'outflow',
          pctBase: 'remaining',
          cadence: 'monthly',
          options: [{ id: createQuickCalcId('opt'), name: 'Commute', expr: '-240' }],
        },
      ],
    },
  ];
}

// ---------------------------------------------------------------------------
// Saved Computations & Flows (explicitly saved by user; board still starts blank on reload)
// ---------------------------------------------------------------------------

const RANDOM_NAME_ADJECTIVES = [
  'Amber',
  'Birch',
  'Cedar',
  'Cobalt',
  'Copper',
  'Crisp',
  'Indigo',
  'Linen',
  'Misty',
  'Nordic',
  'Ochre',
  'Pebble',
  'Quiet',
  'Sage',
  'Silver',
  'Slate',
  'Velvet',
  'Warm',
];

const RANDOM_COMPUTATION_NOUNS = [
  'Ledger',
  'Compass',
  'Draft',
  'Horizon',
  'Plan',
  'Prism',
  'Sketch',
  'Tally',
  'Vector',
];

const RANDOM_FLOW_NOUNS = [
  'Branch',
  'Bridge',
  'Current',
  'Path',
  'Pulse',
  'Ribbon',
  'Route',
  'Stream',
  'Track',
];

/**
 * Generates a short, readable random name (e.g., "Silver Ledger" or "Cedar Stream"),
 * avoiding collisions with any existing saved names when possible.
 */
export function generateRandomQuickCalcName(
  existingNames: readonly string[] = [],
  kind: 'computation' | 'flow' = 'computation',
): string {
  const taken = new Set(existingNames.map(n => n.trim().toLowerCase()));
  const nouns = kind === 'flow' ? RANDOM_FLOW_NOUNS : RANDOM_COMPUTATION_NOUNS;

  for (let attempt = 0; attempt < 24; attempt++) {
    const adj = RANDOM_NAME_ADJECTIVES[Math.floor(Math.random() * RANDOM_NAME_ADJECTIVES.length)];
    const noun = nouns[Math.floor(Math.random() * nouns.length)];
    const candidate = `${adj} ${noun}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  const adj = RANDOM_NAME_ADJECTIVES[Math.floor(Math.random() * RANDOM_NAME_ADJECTIVES.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const suffix = Math.floor(10 + Math.random() * 89);
  return `${adj} ${noun} ${suffix}`;
}

export function cloneQuickCalcTreeWithFreshIds(
  source: QuickCalcTree,
  nameOverride?: string,
): QuickCalcTree {
  return {
    id: createQuickCalcId('tree'),
    name: nameOverride !== undefined ? nameOverride : source.name,
    rows: source.rows.map(row => ({
      ...row,
      id: createQuickCalcId('row'),
      options: row.options.map(opt => ({
        ...opt,
        id: createQuickCalcId('opt'),
      })),
    })),
  };
}

export function cloneQuickCalcStateWithFreshIds(source: QuickCalcState): QuickCalcState {
  return {
    cadenceEnabled: Boolean(source.cadenceEnabled),
    targetPeriod: source.targetPeriod === 'yearly' ? 'yearly' : 'monthly',
    trees:
      source.trees.length > 0
        ? source.trees.map(tree => cloneQuickCalcTreeWithFreshIds(tree))
        : [createBlankQuickCalcTree(0)],
  };
}

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'setItem'>;
type StorageLike = StorageReader & StorageWriter;

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // Ignore storage access errors (e.g., restricted environments)
  }
  return null;
}

function emptySavedLibrary(): SavedQuickCalcLibrary {
  return { version: 1, computations: [], flows: [] };
}

function isValidQuickCalcTree(value: unknown): value is QuickCalcTree {
  if (!value || typeof value !== 'object') return false;
  const t = value as Partial<QuickCalcTree>;
  return typeof t.id === 'string' && typeof t.name === 'string' && Array.isArray(t.rows);
}

function isValidQuickCalcState(value: unknown): value is QuickCalcState {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<QuickCalcState>;
  return (
    Array.isArray(s.trees) &&
    s.trees.every(isValidQuickCalcTree) &&
    typeof s.cadenceEnabled === 'boolean' &&
    (s.targetPeriod === 'monthly' || s.targetPeriod === 'yearly')
  );
}

export function loadSavedQuickCalcLibrary(storage?: StorageReader): SavedQuickCalcLibrary {
  const store = storage ?? getDefaultStorage();
  if (!store) return emptySavedLibrary();
  try {
    const raw = store.getItem(QUICK_CALC_SAVED_STORAGE_KEY);
    if (!raw) return emptySavedLibrary();
    const parsed = JSON.parse(raw) as Partial<SavedQuickCalcLibrary>;
    const computations: SavedQuickCalcComputation[] = Array.isArray(parsed.computations)
      ? parsed.computations.filter(
          (item): item is SavedQuickCalcComputation =>
            Boolean(item) &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            typeof item.savedAt === 'string' &&
            isValidQuickCalcState(item.state),
        )
      : [];
    const flows: SavedQuickCalcFlow[] = Array.isArray(parsed.flows)
      ? parsed.flows.filter(
          (item): item is SavedQuickCalcFlow =>
            Boolean(item) &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            typeof item.savedAt === 'string' &&
            isValidQuickCalcTree(item.tree),
        )
      : [];
    return { version: 1, computations, flows };
  } catch {
    return emptySavedLibrary();
  }
}

export function persistSavedQuickCalcLibrary(
  library: SavedQuickCalcLibrary,
  storage?: StorageWriter,
): void {
  const store = storage ?? getDefaultStorage();
  if (!store) return;
  try {
    store.setItem(QUICK_CALC_SAVED_STORAGE_KEY, JSON.stringify(library));
  } catch {
    // Ignore quota / private-mode storage errors
  }
}

export function saveQuickCalcComputation(
  state: QuickCalcState,
  name?: string,
  storage?: StorageLike,
): { saved: SavedQuickCalcComputation; library: SavedQuickCalcLibrary } {
  const current = loadSavedQuickCalcLibrary(storage);
  const trimmed = name?.trim() ?? '';
  const finalName =
    trimmed ||
    generateRandomQuickCalcName(
      current.computations.map(c => c.name),
      'computation',
    );
  const saved: SavedQuickCalcComputation = {
    id: createQuickCalcId('qcsave'),
    name: finalName,
    savedAt: new Date().toISOString(),
    state: cloneQuickCalcStateWithFreshIds(state),
  };
  const library: SavedQuickCalcLibrary = {
    ...current,
    computations: [saved, ...current.computations],
  };
  persistSavedQuickCalcLibrary(library, storage);
  return { saved, library };
}

export function saveQuickCalcFlow(
  tree: QuickCalcTree,
  name?: string,
  storage?: StorageLike,
): { saved: SavedQuickCalcFlow; library: SavedQuickCalcLibrary } {
  const current = loadSavedQuickCalcLibrary(storage);
  const trimmed = name?.trim() ?? '';
  const finalName =
    trimmed ||
    generateRandomQuickCalcName(
      current.flows.map(f => f.name),
      'flow',
    );
  const saved: SavedQuickCalcFlow = {
    id: createQuickCalcId('qcflow'),
    name: finalName,
    savedAt: new Date().toISOString(),
    tree: cloneQuickCalcTreeWithFreshIds(tree, finalName),
  };
  const library: SavedQuickCalcLibrary = {
    ...current,
    flows: [saved, ...current.flows],
  };
  persistSavedQuickCalcLibrary(library, storage);
  return { saved, library };
}

export function deleteSavedQuickCalcComputation(
  id: string,
  storage?: StorageLike,
): SavedQuickCalcLibrary {
  const current = loadSavedQuickCalcLibrary(storage);
  const library: SavedQuickCalcLibrary = {
    ...current,
    computations: current.computations.filter(c => c.id !== id),
  };
  persistSavedQuickCalcLibrary(library, storage);
  return library;
}

export function deleteSavedQuickCalcFlow(
  id: string,
  storage?: StorageLike,
): SavedQuickCalcLibrary {
  const current = loadSavedQuickCalcLibrary(storage);
  const library: SavedQuickCalcLibrary = {
    ...current,
    flows: current.flows.filter(f => f.id !== id),
  };
  persistSavedQuickCalcLibrary(library, storage);
  return library;
}
