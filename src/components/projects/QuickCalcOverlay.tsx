import {
  useMemo,
  useState,
  useCallback,
  useRef,
  useLayoutEffect,
  useEffect,
} from 'react';
import {
  Plus,
  RotateCcw,
  MoreHorizontal,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Trash2,
  Pin,
  PinOff,
  Copy,
  GitBranch,
  Bookmark,
  BookmarkPlus,
  Shuffle,
  Replace,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Currency } from '@/lib/types';
import { formatCurrency } from '@/lib/currency-service';
import { cn } from '@/lib/utils';
import {
  cloneQuickCalcStateWithFreshIds,
  cloneQuickCalcTreeWithFreshIds,
  computeMultiTreeQuickCalc,
  computeQuickCalc,
  createBlankQuickCalcRows,
  createBlankQuickCalcTree,
  createQuickCalcId,
  createSampleQuickCalcTrees,
  deleteSavedQuickCalcComputation,
  deleteSavedQuickCalcFlow,
  duplicateQuickCalcTree,
  generateRandomQuickCalcName,
  loadSavedQuickCalcLibrary,
  parseSmartQuickCalcInput,
  saveQuickCalcComputation,
  saveQuickCalcFlow,
} from '@/lib/quick-calc';
import type {
  QuickCalcOption,
  QuickCalcRow,
  QuickCalcState,
  QuickCalcTree,
  SavedQuickCalcComputation,
  SavedQuickCalcFlow,
  SavedQuickCalcLibrary,
} from '@/lib/quick-calc';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

interface QuickCalcOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  baseCurrency: Currency;
  state: QuickCalcState;
  onStateChange: React.Dispatch<React.SetStateAction<QuickCalcState>>;
}

interface ConnectorEdge {
  id: string;
  treeId: string;
  fromOptId: string;
  toOptId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface BlockAnchor {
  x: number;
  bottomY: number;
}

interface ConnectorBadge {
  id: string;
  x: number;
  y: number;
  label: string;
  isNeg: boolean;
  accent: string;
}

const INITIAL_VISIBLE_OUTCOMES = 24;

// Light-canvas WCAG-tuned accents (DESIGN.md) used to distinguish scenarios when >= 2 exist
const SCENARIO_ACCENTS = [
  '#16181D',
  '#0369A1',
  '#047857',
  '#6D28D9',
  '#B45309',
  '#BE123C',
];

function getScenarioAccent(index: number, multiScenario: boolean): string {
  if (!multiScenario) return '#16181D';
  return SCENARIO_ACCENTS[index % SCENARIO_ACCENTS.length];
}

function getRectRelativeTo(el: HTMLElement, ancestor: HTMLElement) {
  let left = 0;
  let top = 0;
  let cur: HTMLElement | null = el;
  while (cur && cur !== ancestor) {
    left += cur.offsetLeft;
    top += cur.offsetTop;
    cur = cur.offsetParent as HTMLElement | null;
  }
  return { left, top, width: el.offsetWidth, height: el.offsetHeight };
}

function formatCompactCurrency(amount: number, currency: Currency): string {
  const abs = Math.abs(amount);
  const hasCents = Math.abs(abs - Math.round(abs)) > 0.005;
  const formatted = abs.toLocaleString('en-CH', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  });
  return `${amount < 0 ? '-' : ''}${currency} ${formatted}`;
}

function formatSignedCompact(amount: number, currency: Currency): string {
  if (Math.abs(amount) < 0.005) return `${currency} 0`;
  return `${amount > 0 ? '+' : '-'}${formatCompactCurrency(Math.abs(amount), currency)}`;
}

function formatSavedTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return 'just now';
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m ago`;
  if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function isGenericScenarioName(name: string): boolean {
  const trimmed = name.trim();
  return !trimmed || /^(Flow|Scenario) [A-Z]( \(Copy\))*$/i.test(trimmed);
}

function getFallbackScenarioName(index: number): string {
  return `Scenario ${String.fromCharCode(65 + (index % 26))}`;
}

export function QuickCalcOverlay({
  open,
  onOpenChange,
  baseCurrency,
  state,
  onStateChange,
}: QuickCalcOverlayProps) {
  const { trees } = state;
  const multiScenario = trees.length > 1;

  const isBlankState = useMemo(
    () =>
      trees.length === 1 &&
      trees[0].rows.length === 1 &&
      trees[0].rows[0].options.length === 1 &&
      trees[0].rows[0].options[0].name.trim() === '' &&
      trees[0].rows[0].options[0].expr.trim() === '',
    [trees],
  );

  const [hoveredOptId, setHoveredOptId] = useState<string | null>(null);
  const [hoveredTreeId, setHoveredTreeId] = useState<string | null>(null);
  const [hoveredComboKey, setHoveredComboKey] = useState<string | null>(null);
  const [pinnedComboKey, setPinnedComboKey] = useState<string | null>(null);
  const [sortByAmount, setSortByAmount] = useState(false);
  const [showAllOutcomes, setShowAllOutcomes] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Saved boards & scenarios (explicitly saved; board starts blank on reload)
  const [savedLibrary, setSavedLibrary] = useState<SavedQuickCalcLibrary>(() =>
    loadSavedQuickCalcLibrary(),
  );
  const [savePopoverOpen, setSavePopoverOpen] = useState(false);
  const [savedPopoverOpen, setSavedPopoverOpen] = useState(false);
  const [saveMode, setSaveMode] = useState<'computation' | 'flow'>('computation');
  const [saveFlowTreeId, setSaveFlowTreeId] = useState<string>('');
  const [saveNameInput, setSaveNameInput] = useState('');
  const [suggestedSaveName, setSuggestedSaveName] = useState(() =>
    generateRandomQuickCalcName([], 'computation'),
  );
  const saveNameInputRef = useRef<HTMLInputElement | null>(null);

  const totalSavedCount =
    savedLibrary.computations.length + savedLibrary.flows.length;

  useEffect(() => {
    if (open) {
      setSavedLibrary(loadSavedQuickCalcLibrary());
    }
  }, [open]);

  const rollSuggestedName = useCallback(
    (mode: 'computation' | 'flow') => {
      const existing =
        mode === 'flow'
          ? savedLibrary.flows.map(f => f.name)
          : savedLibrary.computations.map(c => c.name);
      return generateRandomQuickCalcName(existing, mode);
    },
    [savedLibrary],
  );

  const openSavePopover = useCallback(
    (options?: { mode?: 'computation' | 'flow'; treeId?: string }) => {
      const mode = options?.mode ?? 'computation';
      const targetTreeId = options?.treeId ?? trees[0]?.id ?? '';
      const targetTree = trees.find(t => t.id === targetTreeId) ?? trees[0];

      setOpenMenuId(null);
      setSavedPopoverOpen(false);
      setSaveMode(mode);
      setSaveFlowTreeId(targetTreeId);
      setSuggestedSaveName(rollSuggestedName(mode));
      setSaveNameInput(
        mode === 'flow' && targetTree && !isGenericScenarioName(targetTree.name)
          ? targetTree.name.trim()
          : '',
      );
      setSavePopoverOpen(true);
      requestAnimationFrame(() => saveNameInputRef.current?.focus());
    },
    [trees, rollSuggestedName],
  );

  const handleSaveSubmit = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      const chosenName = saveNameInput.trim() || suggestedSaveName;

      if (saveMode === 'flow') {
        const targetTree =
          trees.find(t => t.id === saveFlowTreeId) ?? trees[0];
        if (!targetTree) return;
        const { saved, library } = saveQuickCalcFlow(targetTree, chosenName);
        setSavedLibrary(library);
        setSavePopoverOpen(false);
        toast.success(`Saved scenario "${saved.name}"`);
      } else {
        const { saved, library } = saveQuickCalcComputation(
          { ...state, cadenceEnabled: false },
          chosenName,
        );
        setSavedLibrary(library);
        setSavePopoverOpen(false);
        toast.success(`Saved board "${saved.name}"`);
      }
    },
    [saveMode, saveFlowTreeId, saveNameInput, suggestedSaveName, state, trees],
  );

  const handleLoadSavedComputation = useCallback(
    (item: SavedQuickCalcComputation) => {
      setHoveredOptId(null);
      setHoveredTreeId(null);
      setHoveredComboKey(null);
      setPinnedComboKey(null);
      setShowAllOutcomes(false);
      setOpenMenuId(null);
      setSavedPopoverOpen(false);
      const cloned = cloneQuickCalcStateWithFreshIds(item.state);
      onStateChange({ ...cloned, cadenceEnabled: false });
      toast.success(`Loaded "${item.name}"`);
    },
    [onStateChange],
  );

  const handleLoadSavedFlow = useCallback(
    (item: SavedQuickCalcFlow, mode: 'smart' | 'replace' = 'smart') => {
      setHoveredOptId(null);
      setHoveredTreeId(null);
      setHoveredComboKey(null);
      setPinnedComboKey(null);
      setOpenMenuId(null);
      setSavedPopoverOpen(false);

      const clonedTree = cloneQuickCalcTreeWithFreshIds(item.tree);
      const shouldReplace = mode === 'replace' || isBlankState;

      if (shouldReplace) {
        setShowAllOutcomes(false);
        onStateChange(prev => ({
          ...prev,
          cadenceEnabled: false,
          trees: [clonedTree],
        }));
        toast.success(`Loaded scenario "${item.name}"`);
      } else {
        onStateChange(prev => ({
          ...prev,
          cadenceEnabled: false,
          trees: [...prev.trees, clonedTree],
        }));
        toast.success(`Added scenario "${item.name}"`);
      }
    },
    [isBlankState, onStateChange],
  );

  const handleDeleteSavedComputation = useCallback(
    (item: SavedQuickCalcComputation, e: React.MouseEvent) => {
      e.stopPropagation();
      const next = deleteSavedQuickCalcComputation(item.id);
      setSavedLibrary(next);
      toast.success(`Removed "${item.name}"`);
    },
    [],
  );

  const handleDeleteSavedFlow = useCallback(
    (item: SavedQuickCalcFlow, e: React.MouseEvent) => {
      e.stopPropagation();
      const next = deleteSavedQuickCalcFlow(item.id);
      setSavedLibrary(next);
      toast.success(`Removed "${item.name}"`);
    },
    [],
  );

  const focusTargetIdRef = useRef<string | null>(null);
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const boardRef = useRef<HTMLDivElement | null>(null);
  const blockRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [edges, setEdges] = useState<ConnectorEdge[]>([]);
  const [blockAnchors, setBlockAnchors] = useState<Record<string, BlockAnchor>>({});
  const [boardSize, setBoardSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  // Focus first value input when opening a blank board so user can type numbers immediately
  useEffect(() => {
    if (!open || !isBlankState) return;
    const firstOptId = trees[0]?.rows[0]?.options[0]?.id;
    if (!firstOptId) return;
    const raf = requestAnimationFrame(() => {
      inputRefs.current.get(`opt-expr-${firstOptId}`)?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [open, isBlankState, trees]);

  const computed = useMemo(
    () =>
      computeMultiTreeQuickCalc(trees, {
        cadenceEnabled: false,
        targetPeriod: 'monthly',
      }),
    [trees],
  );

  const hasAnyEnteredValue = useMemo(
    () =>
      trees.some(t =>
        t.rows.some(r => r.options.some(o => o.expr.trim() !== '')),
      ),
    [trees],
  );

  const effectivePinnedKey = useMemo(() => {
    if (!pinnedComboKey) return null;
    return computed.outcomes.some(o => o.globalKey === pinnedComboKey)
      ? pinnedComboKey
      : null;
  }, [pinnedComboKey, computed.outcomes]);

  const activeTraceKey = hoveredComboKey ?? effectivePinnedKey;
  const activeTraceOutcome = useMemo(
    () =>
      activeTraceKey
        ? computed.outcomes.find(o => o.globalKey === activeTraceKey) ?? null
        : null,
    [activeTraceKey, computed.outcomes],
  );
  const pinnedOutcome = useMemo(
    () =>
      effectivePinnedKey
        ? computed.outcomes.find(o => o.globalKey === effectivePinnedKey) ?? null
        : null,
    [effectivePinnedKey, computed.outcomes],
  );

  const activeTraceOptIds = useMemo(() => {
    const set = new Set<string>();
    if (activeTraceOutcome) {
      for (const p of activeTraceOutcome.picks) {
        set.add(p.optId);
      }
    }
    return set;
  }, [activeTraceOutcome]);

  const activeTraceEdgePairs = useMemo(() => {
    const set = new Set<string>();
    if (!activeTraceOutcome) return set;
    const activeIds = activeTraceOutcome.trace
      .map(t => t.optId)
      .filter((id): id is string => Boolean(id));
    for (let i = 0; i < activeIds.length - 1; i++) {
      set.add(`${activeTraceOutcome.treeId}:${activeIds[i]}->${activeIds[i + 1]}`);
    }
    return set;
  }, [activeTraceOutcome]);

  // Measure block positions per scenario via layout offsets (immune to dialog zoom animations and scrolling)
  const measureConnectors = useCallback(() => {
    const board = boardRef.current;
    if (!board) return;
    const nextEdges: ConnectorEdge[] = [];
    const nextAnchors: Record<string, BlockAnchor> = {};

    for (const tree of trees) {
      for (const row of tree.rows) {
        for (const opt of row.options) {
          const el = blockRefs.current.get(opt.id);
          if (!el) continue;
          const rect = getRectRelativeTo(el, board);
          nextAnchors[opt.id] = {
            x: rect.left + rect.width / 2,
            bottomY: rect.top + rect.height,
          };
        }
      }

      for (let i = 0; i < tree.rows.length - 1; i++) {
        const fromOpts = tree.rows[i].options;
        const toOpts = tree.rows[i + 1].options;
        for (const f of fromOpts) {
          const fEl = blockRefs.current.get(f.id);
          if (!fEl) continue;
          const fRect = getRectRelativeTo(fEl, board);
          const x1 = fRect.left + fRect.width / 2;
          const y1 = fRect.top + fRect.height;

          for (const t of toOpts) {
            const tEl = blockRefs.current.get(t.id);
            if (!tEl) continue;
            const tRect = getRectRelativeTo(tEl, board);
            const x2 = tRect.left + tRect.width / 2;
            const y2 = tRect.top;
            nextEdges.push({
              id: `${tree.id}:${f.id}->${t.id}`,
              treeId: tree.id,
              fromOptId: f.id,
              toOptId: t.id,
              x1,
              y1,
              x2,
              y2,
            });
          }
        }
      }
    }

    setBoardSize({ w: board.scrollWidth, h: board.scrollHeight });
    setBlockAnchors(nextAnchors);
    setEdges(nextEdges);
  }, [trees]);

  useLayoutEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(measureConnectors);
    return () => cancelAnimationFrame(raf);
  }, [open, trees, measureConnectors]);

  useEffect(() => {
    if (!open) return;
    const board = boardRef.current;
    if (!board || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureConnectors());
    ro.observe(board);
    return () => ro.disconnect();
  }, [open, measureConnectors]);

  // Compute running-total pills positioned directly on connectors when hovering a block or tracing a path
  const connectorBadges = useMemo<ConnectorBadge[]>(() => {
    if (!hasAnyEnteredValue) return [];

    // Mode 1: Hovering or pinning a specific outcome in the right panel
    if (activeTraceOutcome) {
      const runningByOptId = new Map<string, number>();
      for (const step of activeTraceOutcome.trace) {
        if (step.optId) {
          runningByOptId.set(step.optId, step.running);
        }
      }
      const accent = getScenarioAccent(activeTraceOutcome.treeIndex, multiScenario);
      const badges: ConnectorBadge[] = [];

      for (const edge of edges) {
        if (!activeTraceEdgePairs.has(edge.id)) continue;
        const val = runningByOptId.get(edge.fromOptId);
        if (val === undefined) continue;
        badges.push({
          id: `trace:${edge.id}`,
          x: (edge.x1 + edge.x2) / 2,
          y: (edge.y1 + edge.y2) / 2,
          label: formatCompactCurrency(val, baseCurrency),
          isNeg: val < 0,
          accent,
        });
      }
      return badges;
    }

    // Mode 2: Hovering a specific block on the canvas
    if (!hoveredOptId) return [];

    let foundTreeIdx = -1;
    let foundTree: QuickCalcTree | null = null;
    let foundRowIdx = -1;
    for (let tIdx = 0; tIdx < trees.length; tIdx++) {
      const tree = trees[tIdx];
      for (let rIdx = 0; rIdx < tree.rows.length; rIdx++) {
        if (tree.rows[rIdx].options.some(o => o.id === hoveredOptId)) {
          foundTreeIdx = tIdx;
          foundTree = tree;
          foundRowIdx = rIdx;
          break;
        }
      }
      if (foundTree) break;
    }
    if (!foundTree || foundRowIdx < 0) return [];

    const matchingOutcomes = computed.outcomes.filter(
      o =>
        o.treeId === foundTree!.id &&
        o.trace[foundRowIdx]?.optId === hoveredOptId,
    );
    if (matchingOutcomes.length === 0) return [];

    let minRun = Infinity;
    let maxRun = -Infinity;
    for (const o of matchingOutcomes) {
      const val = o.trace[foundRowIdx]?.running ?? 0;
      if (val < minRun) minRun = val;
      if (val > maxRun) maxRun = val;
    }
    if (!Number.isFinite(minRun) || !Number.isFinite(maxRun)) return [];

    const label =
      Math.abs(maxRun - minRun) < 0.01
        ? formatCompactCurrency(maxRun, baseCurrency)
        : `${formatCompactCurrency(minRun, baseCurrency)} – ${formatCompactCurrency(maxRun, baseCurrency)}`;
    const accent = getScenarioAccent(foundTreeIdx, multiScenario);
    const outgoing = edges.filter(e => e.fromOptId === hoveredOptId);

    if (outgoing.length === 1) {
      const e = outgoing[0];
      return [
        {
          id: `hover:${hoveredOptId}`,
          x: (e.x1 + e.x2) / 2,
          y: (e.y1 + e.y2) / 2,
          label,
          isNeg: maxRun < 0,
          accent,
        },
      ];
    }

    if (outgoing.length > 1) {
      return [
        {
          id: `hover:${hoveredOptId}`,
          x: outgoing[0].x1,
          y: outgoing[0].y1 + 20,
          label,
          isNeg: maxRun < 0,
          accent,
        },
      ];
    }

    // Bottom-most block: show pill on the vertical stem directly below it
    const anchor = blockAnchors[hoveredOptId];
    if (!anchor) return [];
    return [
      {
        id: `hover-stem:${hoveredOptId}`,
        x: anchor.x,
        y: anchor.bottomY + 14,
        label,
        isNeg: maxRun < 0,
        accent,
      },
    ];
  }, [
    hasAnyEnteredValue,
    activeTraceOutcome,
    activeTraceEdgePairs,
    hoveredOptId,
    edges,
    blockAnchors,
    trees,
    computed.outcomes,
    baseCurrency,
    multiScenario,
  ]);

  const updateTrees = useCallback(
    (updater: (prev: QuickCalcTree[]) => QuickCalcTree[]) => {
      onStateChange(prev => ({
        ...prev,
        cadenceEnabled: false,
        trees: updater(prev.trees),
      }));
    },
    [onStateChange],
  );

  const updateTreeRows = useCallback(
    (treeId: string, updater: (prev: QuickCalcRow[]) => QuickCalcRow[]) => {
      updateTrees(prev =>
        prev.map(t => (t.id === treeId ? { ...t, rows: updater(t.rows) } : t)),
      );
    },
    [updateTrees],
  );

  const handleReset = useCallback(() => {
    setHoveredOptId(null);
    setHoveredTreeId(null);
    setHoveredComboKey(null);
    setPinnedComboKey(null);
    setShowAllOutcomes(false);
    setOpenMenuId(null);
    const blankTree = createBlankQuickCalcTree(0);
    const firstOptId = blankTree.rows[0]?.options[0]?.id;
    if (firstOptId) {
      focusTargetIdRef.current = `opt-expr-${firstOptId}`;
    }
    onStateChange({
      trees: [blankTree],
      cadenceEnabled: false,
      targetPeriod: 'monthly',
    });
  }, [onStateChange]);

  const handleLoadSample = useCallback(() => {
    setHoveredOptId(null);
    setHoveredTreeId(null);
    setHoveredComboKey(null);
    setPinnedComboKey(null);
    setShowAllOutcomes(false);
    onStateChange(prev => ({
      ...prev,
      cadenceEnabled: false,
      trees: createSampleQuickCalcTrees(),
    }));
  }, [onStateChange]);

  const handleAddTree = useCallback(() => {
    updateTrees(prev => {
      const nextTree = createBlankQuickCalcTree(prev.length);
      const firstOptId = nextTree.rows[0]?.options[0]?.id;
      if (firstOptId) {
        focusTargetIdRef.current = `opt-expr-${firstOptId}`;
      }
      return [...prev, nextTree];
    });
  }, [updateTrees]);

  const handleRenameTree = useCallback(
    (treeId: string, name: string) => {
      updateTrees(prev => prev.map(t => (t.id === treeId ? { ...t, name } : t)));
    },
    [updateTrees],
  );

  const handleDuplicateTree = useCallback(
    (treeId: string) => {
      setOpenMenuId(null);
      updateTrees(prev => {
        const idx = prev.findIndex(t => t.id === treeId);
        if (idx < 0) return prev;
        const copy = duplicateQuickCalcTree(prev[idx]);
        const next = [...prev];
        next.splice(idx + 1, 0, copy);
        return next;
      });
    },
    [updateTrees],
  );

  const handleDeleteTree = useCallback(
    (treeId: string) => {
      setOpenMenuId(null);
      updateTrees(prev => {
        const filtered = prev.filter(t => t.id !== treeId);
        return filtered.length > 0 ? filtered : [createBlankQuickCalcTree(0)];
      });
    },
    [updateTrees],
  );

  const handleAddNextLayer = useCallback(
    (treeId: string) => {
      const newRowId = createQuickCalcId('row');
      const newOptId = createQuickCalcId('opt');
      focusTargetIdRef.current = `opt-expr-${newOptId}`;
      updateTreeRows(treeId, prev => [
        ...prev,
        {
          id: newRowId,
          label: '',
          kind: prev.length === 0 ? 'inflow' : 'outflow',
          pctBase: 'remaining',
          cadence: 'monthly',
          options: [{ id: newOptId, name: '', expr: '' }],
        },
      ]);
    },
    [updateTreeRows],
  );

  const handleAddAlternative = useCallback(
    (treeId: string, rowId: string) => {
      const newOptId = createQuickCalcId('opt');
      focusTargetIdRef.current = `opt-expr-${newOptId}`;
      updateTreeRows(treeId, prev =>
        prev.map(r => {
          if (r.id !== rowId) return r;
          return {
            ...r,
            options: [
              ...r.options,
              {
                id: newOptId,
                name: '',
                expr: '',
                pctBase: r.pctBase,
                cadence: r.cadence,
              },
            ],
          };
        }),
      );
    },
    [updateTreeRows],
  );

  const handleUpdateOption = useCallback(
    (
      treeId: string,
      rowId: string,
      optId: string,
      patch: Partial<Pick<QuickCalcOption, 'name' | 'expr' | 'muted' | 'pctBase' | 'cadence'>>,
    ) => {
      updateTreeRows(treeId, prev =>
        prev.map(r =>
          r.id === rowId
            ? {
                ...r,
                options: r.options.map(o =>
                  o.id === optId ? { ...o, ...patch } : o,
                ),
              }
            : r,
        ),
      );
    },
    [updateTreeRows],
  );

  const handleMoveLayer = useCallback(
    (treeId: string, rowId: string, direction: -1 | 1) => {
      setOpenMenuId(null);
      updateTreeRows(treeId, prev => {
        const idx = prev.findIndex(r => r.id === rowId);
        const nextIdx = idx + direction;
        if (idx < 0 || nextIdx < 0 || nextIdx >= prev.length) return prev;
        const copy = [...prev];
        const [item] = copy.splice(idx, 1);
        copy.splice(nextIdx, 0, item);
        return copy;
      });
    },
    [updateTreeRows],
  );

  const handleDeleteOptionOrLayer = useCallback(
    (treeId: string, rowId: string, optId: string) => {
      setOpenMenuId(null);
      updateTreeRows(treeId, prev => {
        const next = prev
          .map(r => {
            if (r.id !== rowId) return r;
            if (r.options.length <= 1) return null;
            return { ...r, options: r.options.filter(o => o.id !== optId) };
          })
          .filter((r): r is QuickCalcRow => r !== null);
        return next.length > 0 ? next : createBlankQuickCalcRows();
      });
    },
    [updateTreeRows],
  );

  const registerInputRef = useCallback(
    (el: HTMLInputElement | null, targetId: string) => {
      if (el) {
        inputRefs.current.set(targetId, el);
        if (focusTargetIdRef.current === targetId) {
          focusTargetIdRef.current = null;
          requestAnimationFrame(() => el.focus());
        }
      } else {
        inputRefs.current.delete(targetId);
      }
    },
    [],
  );

  const displayedOutcomes = useMemo(() => {
    const base = sortByAmount
      ? [...computed.outcomes].sort((a, b) => b.running - a.running)
      : computed.outcomes;
    return showAllOutcomes ? base : base.slice(0, INITIAL_VISIBLE_OUTCOMES);
  }, [computed.outcomes, sortByAmount, showAllOutcomes]);

  // Subtle vertical stagger for dots on the shared range axis that land within 3.2% of each other
  const rangeDots = useMemo(() => {
    const sorted = [...computed.outcomes].sort(
      (a, b) => a.rangePositionPct - b.rangePositionPct,
    );
    const laneLastPos: number[] = [];
    return sorted.map(outcome => {
      let lane = 0;
      while (
        lane < laneLastPos.length &&
        outcome.rangePositionPct - laneLastPos[lane] < 3.2
      ) {
        lane++;
      }
      laneLastPos[lane] = outcome.rangePositionPct;
      return { outcome, lane };
    });
  }, [computed.outcomes]);

  const maxDotLane = rangeDots.reduce((acc, d) => Math.max(acc, d.lane), 0);

  const singleOutcome = computed.outcomes[0] ?? null;
  const resultCardTone = !hasAnyEnteredValue
    ? 'bg-[#F4F3EF]'
    : computed.finalMax < 0
      ? 'bg-[#FFEBEF]'
      : computed.finalMin >= 0
        ? 'bg-[#E7F8F0]'
        : 'bg-[#FEF5E4]';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-w-[96vw] sm:max-w-[min(96vw,78rem)] lg:max-w-[min(96vw,88rem)] h-[86vh] max-h-[840px] p-0 sm:p-0 gap-0 flex flex-col overflow-hidden rounded-[28px] border-0 bg-[#FCFCFA] ring-1 ring-[#16181D]/[0.08] shadow-[0_24px_64px_-16px_rgba(22,24,29,0.18)]">
        {/* Clean Editorial Header */}
        <DialogHeader className="px-6 py-4 border-b border-[#E4E2DC]/75 bg-[#FCFCFA] shrink-0 text-left">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-10">
            <div className="flex items-baseline gap-3 min-w-0">
              <DialogTitle className="font-sans text-[17px] font-semibold tracking-[-0.015em] text-[#16181D]">
                Quick Calc
              </DialogTitle>
              <DialogDescription className="text-[13px] text-[#656B78]">
                Whatever you do here will not be affecting your current or projected cash, and will be deleted on reload unless you save it
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAddTree}
                title="Add another independent scenario to compare on the same scale"
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#F4F3EF] text-[12.5px] font-semibold text-[#16181D] hover:bg-[#ECEAE4] transition-all duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] cursor-pointer"
              >
                <GitBranch className="h-3.5 w-3.5 text-[#474C57]" />
                <span>New scenario</span>
              </button>

              <Popover
                open={savePopoverOpen}
                onOpenChange={(isOpen) => {
                  if (isOpen) {
                    openSavePopover();
                  } else {
                    setSavePopoverOpen(false);
                  }
                }}
              >
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    disabled={isBlankState}
                    title={
                      isBlankState
                        ? 'Enter values to save a board or scenario'
                        : 'Save this board or scenario to load later'
                    }
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#F4F3EF] text-[12.5px] font-semibold text-[#16181D] hover:bg-[#ECEAE4] disabled:opacity-45 disabled:pointer-events-none transition-all duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] cursor-pointer"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5 text-[#474C57]" />
                    <span>Save</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-76 p-4 rounded-2xl text-xs space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[#16181D]">Save for later</span>
                    <SegmentedControl
                      size="xs"
                      ariaLabel="Save type"
                      value={saveMode}
                      onValueChange={(val) => {
                        const nextMode = val as 'computation' | 'flow';
                        setSaveMode(nextMode);
                        setSuggestedSaveName(rollSuggestedName(nextMode));
                        if (nextMode === 'flow') {
                          const targetId = saveFlowTreeId || trees[0]?.id || '';
                          setSaveFlowTreeId(targetId);
                          const targetTree = trees.find(t => t.id === targetId);
                          if (targetTree && !isGenericScenarioName(targetTree.name) && !saveNameInput.trim()) {
                            setSaveNameInput(targetTree.name.trim());
                          }
                        }
                      }}
                      options={[
                        { value: 'computation', label: 'Board' },
                        { value: 'flow', label: 'Scenario' },
                      ]}
                    />
                  </div>

                  {saveMode === 'flow' && trees.length > 1 && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-[#656B78]">Which scenario</span>
                      <div className="flex flex-wrap gap-1.5">
                        {trees.map((t, idx) => {
                          const selected = (saveFlowTreeId || trees[0]?.id) === t.id;
                          const label = t.name.trim() || getFallbackScenarioName(idx);
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                setSaveFlowTreeId(t.id);
                                if (!isGenericScenarioName(t.name)) {
                                  setSaveNameInput(t.name.trim());
                                }
                              }}
                              className={cn(
                                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-colors cursor-pointer',
                                selected
                                  ? 'bg-[#16181D] text-white font-medium'
                                  : 'bg-[#F4F3EF] text-[#474C57] hover:bg-[#ECEAE4] hover:text-[#16181D]',
                              )}
                            >
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{
                                  backgroundColor: selected
                                    ? '#FFFFFF'
                                    : getScenarioAccent(idx, true),
                                }}
                              />
                              <span className="truncate max-w-[120px]">{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleSaveSubmit} className="space-y-2.5">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="quick-calc-save-name"
                        className="text-xs font-medium text-[#656B78]"
                      >
                        Name (optional)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={saveNameInputRef}
                          id="quick-calc-save-name"
                          type="text"
                          value={saveNameInput}
                          onChange={(e) => setSaveNameInput(e.target.value)}
                          placeholder={suggestedSaveName}
                          className="flex-1 min-w-0 h-9 rounded-xl bg-[#F4F3EF] px-3 text-[13px] text-[#16181D] placeholder:text-[#656B78]/70 focus:outline-none focus:ring-2 focus:ring-[#16181D]/15"
                        />
                        <button
                          type="button"
                          onClick={() => setSuggestedSaveName(rollSuggestedName(saveMode))}
                          title="Generate another random name"
                          aria-label="Generate another random name"
                          className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-xl bg-[#F4F3EF] text-[#474C57] hover:text-[#16181D] hover:bg-[#ECEAE4] cursor-pointer transition-colors"
                        >
                          <Shuffle className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {!saveNameInput.trim() && (
                        <p className="text-xs text-[#656B78]">
                          Leave blank to save as{' '}
                          <span className="text-[#16181D] font-semibold">
                            {suggestedSaveName}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-[#656B78]">
                        {saveMode === 'flow'
                          ? 'Saves 1 scenario'
                          : `Saves ${trees.length === 1 ? 'entire board' : `all ${trees.length} scenarios`}`}
                      </span>
                      <Button type="submit" size="sm" className="h-8 px-4 rounded-full text-xs">
                        Save
                      </Button>
                    </div>
                  </form>
                </PopoverContent>
              </Popover>

              <Popover
                open={savedPopoverOpen}
                onOpenChange={(isOpen) => {
                  if (isOpen) {
                    setSavePopoverOpen(false);
                    setOpenMenuId(null);
                    setSavedLibrary(loadSavedQuickCalcLibrary());
                  }
                  setSavedPopoverOpen(isOpen);
                }}
              >
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    title="Load a saved board or scenario"
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#F4F3EF] text-[12.5px] font-semibold text-[#16181D] hover:bg-[#ECEAE4] transition-all duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] cursor-pointer"
                  >
                    <Bookmark className="h-3.5 w-3.5 text-[#474C57]" />
                    <span>Saved</span>
                    {totalSavedCount > 0 && (
                      <span className="ml-0.5 inline-flex items-center justify-center rounded-full bg-white px-1.5 py-0.5 text-xs font-semibold tabular-nums text-[#16181D]">
                        {totalSavedCount}
                      </span>
                    )}
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="w-80 max-h-[65vh] overflow-y-auto p-3 rounded-2xl text-xs space-y-3"
                >
                  {totalSavedCount === 0 ? (
                    <div className="px-2 py-4 text-center space-y-1.5">
                      <p className="text-[13px] font-semibold text-[#16181D]">No saved items yet</p>
                      <p className="text-xs text-[#656B78] leading-relaxed">
                        Quick Calc clears when you reload the app. Use{' '}
                        <span className="font-semibold text-[#16181D]">Save</span> to keep a
                        board or scenario for later.
                      </p>
                    </div>
                  ) : (
                    <>
                      {savedLibrary.computations.length > 0 && (
                        <div className="space-y-1">
                          <div className="px-2 pt-0.5 text-xs font-semibold text-[#656B78]">
                            Saved boards
                          </div>
                          <div className="space-y-0.5">
                            {savedLibrary.computations.map((item) => {
                              const summary = computeMultiTreeQuickCalc(item.state.trees, {
                                cadenceEnabled: false,
                                targetPeriod: 'monthly',
                              });
                              const scenarioCount = item.state.trees.length;
                              const timeLabel = formatSavedTimestamp(item.savedAt);
                              return (
                                <div
                                  key={item.id}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => handleLoadSavedComputation(item)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      handleLoadSavedComputation(item);
                                    }
                                  }}
                                  className="group flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl hover:bg-[#F4F3EF] cursor-pointer transition-colors"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[13px] font-semibold text-[#16181D] truncate">
                                      {item.name}
                                    </div>
                                    <div className="text-xs text-[#656B78] tabular-nums truncate">
                                      {scenarioCount}{' '}
                                      {scenarioCount === 1 ? 'scenario' : 'scenarios'} ·{' '}
                                      {summary.totalCombinations}{' '}
                                      {summary.totalCombinations === 1 ? 'path' : 'paths'}
                                      {timeLabel ? ` · ${timeLabel}` : ''}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => handleDeleteSavedComputation(item, e)}
                                    title="Delete saved board"
                                    aria-label={`Delete saved board ${item.name}`}
                                    className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-full text-[#656B78] opacity-60 group-hover:opacity-100 hover:text-rose-700 hover:bg-[#FFEBEF] cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {savedLibrary.flows.length > 0 && (
                        <div className="space-y-1">
                          <div className="px-2 pt-0.5 flex items-center justify-between text-xs font-semibold text-[#656B78]">
                            <span>Saved scenarios</span>
                            <span className="font-normal text-xs">
                              {isBlankState ? 'Click to load' : 'Click to add'}
                            </span>
                          </div>
                          <div className="space-y-0.5">
                            {savedLibrary.flows.map((item) => {
                              const summary = computeQuickCalc(item.tree.rows);
                              const stepCount = item.tree.rows.length;
                              const timeLabel = formatSavedTimestamp(item.savedAt);
                              return (
                                <div
                                  key={item.id}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => handleLoadSavedFlow(item, 'smart')}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      handleLoadSavedFlow(item, 'smart');
                                    }
                                  }}
                                  className="group flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl hover:bg-[#F4F3EF] cursor-pointer transition-colors"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[13px] font-semibold text-[#16181D] truncate">
                                      {item.name}
                                    </div>
                                    <div className="text-xs text-[#656B78] tabular-nums truncate">
                                      {stepCount} {stepCount === 1 ? 'step' : 'steps'} ·{' '}
                                      {summary.totalCombinations}{' '}
                                      {summary.totalCombinations === 1 ? 'path' : 'paths'}
                                      {timeLabel ? ` · ${timeLabel}` : ''}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    {!isBlankState && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleLoadSavedFlow(item, 'replace');
                                        }}
                                        title="Replace current board with only this scenario"
                                        aria-label={`Replace board with scenario ${item.name}`}
                                        className="h-7 w-7 inline-flex items-center justify-center rounded-full text-[#656B78] opacity-60 group-hover:opacity-100 hover:text-[#16181D] hover:bg-[#ECEAE4] cursor-pointer transition-colors"
                                      >
                                        <Replace className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => handleDeleteSavedFlow(item, e)}
                                      title="Delete saved scenario"
                                      aria-label={`Delete saved scenario ${item.name}`}
                                      className="h-7 w-7 inline-flex items-center justify-center rounded-full text-[#656B78] opacity-60 group-hover:opacity-100 hover:text-rose-700 hover:bg-[#FFEBEF] cursor-pointer transition-colors"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </PopoverContent>
              </Popover>

              <button
                type="button"
                onClick={handleReset}
                title="Clear board"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[12.5px] font-medium text-[#474C57] hover:text-[#16181D] hover:bg-[#F4F3EF] transition-all duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </DialogHeader>

        {/* Split Side-by-Side Body: Porcelain Canvas + Divided Summary Panel */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1.95fr)_minmax(297px,1fr)] divide-y lg:divide-y-0 lg:divide-x divide-[#E4E2DC]/80 overflow-hidden">
          {/* LEFT: Open Porcelain Dot-Grid Canvas */}
          <div
            className="min-h-0 overflow-auto bg-[#FCFCFA]"
            style={{
              backgroundImage:
                'radial-gradient(#E4E2DC 1px, transparent 1px)',
              backgroundSize: '22px 22px',
            }}
          >
            <div
              ref={boardRef}
              className="relative min-w-full min-h-full px-10 py-8 flex flex-col items-center justify-start"
            >
              {/* Dynamic SVG Connectors (strictly intra-scenario) */}
              {edges.length > 0 && boardSize.w > 0 && (
                <svg
                  className="pointer-events-none absolute inset-0 overflow-visible"
                  width={boardSize.w}
                  height={boardSize.h}
                  aria-hidden="true"
                >
                  {edges.map(edge => {
                    const midY = (edge.y1 + edge.y2) / 2;
                    const d = `M ${edge.x1} ${edge.y1} C ${edge.x1} ${midY}, ${edge.x2} ${midY}, ${edge.x2} ${edge.y2}`;

                    const isTraceEdge = activeTraceEdgePairs.has(edge.id);
                    const touchesHoveredOpt =
                      !activeTraceKey &&
                      Boolean(
                        hoveredOptId &&
                          (edge.fromOptId === hoveredOptId || edge.toOptId === hoveredOptId),
                      );
                    const matchesHoveredTree =
                      !activeTraceKey && !hoveredOptId && hoveredTreeId === edge.treeId;
                    const isHighlighted =
                      isTraceEdge || touchesHoveredOpt || matchesHoveredTree;
                    const isDimmed =
                      (Boolean(activeTraceKey) && !isTraceEdge) ||
                      (Boolean(!activeTraceKey && hoveredOptId) && !touchesHoveredOpt) ||
                      (Boolean(!activeTraceKey && !hoveredOptId && hoveredTreeId) &&
                        !matchesHoveredTree);

                    const treeIdx = trees.findIndex(t => t.id === edge.treeId);
                    const strokeColor = isHighlighted
                      ? getScenarioAccent(Math.max(0, treeIdx), multiScenario)
                      : '#D4D1C8';

                    return (
                      <path
                        key={edge.id}
                        d={d}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isHighlighted ? 2 : 1.35}
                        strokeOpacity={isDimmed ? 0.22 : 1}
                        className="transition-[stroke,stroke-opacity,stroke-width] duration-180"
                      />
                    );
                  })}
                </svg>
              )}

              {/* Hover/Trace Running-Total Pills Directly on Active Connectors */}
              {connectorBadges.length > 0 && (
                <div className="pointer-events-none absolute inset-0 z-20 overflow-visible">
                  {connectorBadges.map(badge => (
                    <div
                      key={badge.id}
                      style={{
                        left: `${badge.x}px`,
                        top: `${badge.y}px`,
                      }}
                      className={cn(
                        'absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-sans font-semibold tabular-nums whitespace-nowrap shadow-[0_4px_12px_-4px_rgba(22,24,29,0.16)] ring-1 transition-all duration-150',
                        badge.isNeg
                          ? 'bg-[#FFEBEF] text-rose-700 ring-rose-700/20'
                          : 'bg-white text-[#16181D] ring-[#16181D]/12',
                      )}
                    >
                      {badge.label}
                    </div>
                  ))}
                </div>
              )}

              {/* Side-by-side Independent Scenarios */}
              <div className="relative z-10 flex items-start justify-center gap-16 min-w-max mx-auto px-28">
                {trees.map((tree, tIdx) => {
                  const scenarioAccent = getScenarioAccent(tIdx, multiScenario);
                  const isOtherTreeTraced =
                    Boolean(activeTraceOutcome && activeTraceOutcome.treeId !== tree.id) ||
                    Boolean(!activeTraceOutcome && hoveredTreeId && hoveredTreeId !== tree.id);

                  return (
                    <div
                      key={tree.id}
                      className={cn(
                        'flex flex-col items-center transition-opacity duration-180',
                        tIdx > 0 && 'pl-12 border-l border-[#E4E2DC]/80',
                        isOtherTreeTraced && 'opacity-35',
                      )}
                    >
                      {/* Editable Scenario Header (shown when >= 2 scenarios exist) */}
                      {multiScenario && (
                        <div className="group/tree mb-5 flex items-center gap-2 px-3 py-1 rounded-full bg-[#F4F3EF]">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: scenarioAccent }}
                          />
                          <input
                            type="text"
                            value={tree.name}
                            onChange={(e) => handleRenameTree(tree.id, e.target.value)}
                            placeholder={getFallbackScenarioName(tIdx)}
                            aria-label="Scenario name"
                            className="w-28 bg-transparent text-[13px] font-semibold text-[#16181D] placeholder:text-[#656B78]/70 focus:outline-none text-center"
                          />
                          <Popover
                            open={openMenuId === `tree:${tree.id}`}
                            onOpenChange={(isOpen) =>
                              setOpenMenuId(isOpen ? `tree:${tree.id}` : null)
                            }
                          >
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                aria-label="Scenario options"
                                className={cn(
                                  'h-6 w-6 inline-flex items-center justify-center rounded-full text-[#474C57] hover:text-[#16181D] hover:bg-white transition-all cursor-pointer',
                                  openMenuId === `tree:${tree.id}`
                                    ? 'opacity-100 bg-white'
                                    : 'opacity-70 group-hover/tree:opacity-100 focus-visible:opacity-100',
                                )}
                              >
                                <MoreHorizontal className="h-3.5 w-3.5" />
                              </button>
                            </PopoverTrigger>
                            <PopoverContent align="center" className="w-48 p-1.5 rounded-2xl text-xs space-y-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  openSavePopover({ mode: 'flow', treeId: tree.id })
                                }
                                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[#16181D] hover:bg-[#F4F3EF] text-left cursor-pointer transition-colors"
                              >
                                <BookmarkPlus className="h-3.5 w-3.5 text-[#474C57]" />
                                <span>Save scenario</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDuplicateTree(tree.id)}
                                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[#16181D] hover:bg-[#F4F3EF] text-left cursor-pointer transition-colors"
                              >
                                <Copy className="h-3.5 w-3.5 text-[#474C57]" />
                                <span>Duplicate scenario</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTree(tree.id)}
                                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-[#FFEBEF] text-rose-700 text-left cursor-pointer transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Remove scenario</span>
                              </button>
                            </PopoverContent>
                          </Popover>
                        </div>
                      )}

                      {/* Steps Top-to-Bottom inside this Scenario */}
                      <div className="flex flex-col items-center gap-10">
                        {tree.rows.map((row, rIdx) => {
                          const tracedStep =
                            activeTraceOutcome && activeTraceOutcome.treeId === tree.id
                              ? activeTraceOutcome.trace[rIdx] ?? null
                              : null;

                          return (
                            <div
                              key={row.id}
                              className="relative flex items-center justify-center"
                            >
                              {/* Peer Blocks in This Step */}
                              <div className="flex items-stretch justify-center gap-3.5">
                                {row.options.map((opt, optIdx) => {
                                  const parsed = parseSmartQuickCalcInput(opt.expr, row.kind);
                                  const effPctBase = opt.pctBase ?? row.pctBase;
                                  const isMuted = Boolean(row.muted || opt.muted);
                                  const isInTracedTree =
                                    activeTraceOutcome?.treeId === tree.id;
                                  const isLit = activeTraceOutcome
                                    ? isInTracedTree && activeTraceOptIds.has(opt.id)
                                    : hoveredOptId === opt.id;
                                  const isDimmed = Boolean(
                                    isInTracedTree && !isLit && !isMuted,
                                  );

                                  const sampleTrace =
                                    tracedStep && tracedStep.optId === opt.id
                                      ? tracedStep
                                      : computed.outcomes.find(
                                          o =>
                                            o.treeId === tree.id &&
                                            o.trace[rIdx]?.optId === opt.id,
                                        )?.trace[rIdx] ?? null;

                                  const valueTone = !parsed.valid
                                    ? 'text-rose-700'
                                    : parsed.isEmpty
                                      ? 'text-[#16181D]'
                                      : parsed.kind === 'inflow'
                                        ? 'text-emerald-700'
                                        : parsed.kind === 'percent'
                                          ? 'text-amber-700'
                                          : 'text-[#16181D]';

                                  const subHint = (() => {
                                    if (parsed.isEmpty || !parsed.valid || isMuted) return null;
                                    if (parsed.kind === 'percent') {
                                      const impact =
                                        sampleTrace && Math.abs(sampleTrace.delta) > 0.005
                                          ? formatSignedCompact(sampleTrace.delta, baseCurrency)
                                          : null;
                                      if (effPctBase === 'gross') {
                                        return impact ? `${impact} · of starting` : '% of starting';
                                      }
                                      return impact;
                                    }
                                    if (parsed.isFormula) {
                                      const signed = parsed.sign * parsed.value;
                                      return `= ${formatSignedCompact(signed, baseCurrency)}`;
                                    }
                                    return null;
                                  })();

                                  const menuKey = `opt:${opt.id}`;

                                  return (
                                    <div
                                      key={opt.id}
                                      ref={(el) => {
                                        if (el) blockRefs.current.set(opt.id, el);
                                        else blockRefs.current.delete(opt.id);
                                      }}
                                      onMouseEnter={() => {
                                        if (!isMuted) setHoveredOptId(opt.id);
                                      }}
                                      onMouseLeave={() => {
                                        if (hoveredOptId === opt.id) setHoveredOptId(null);
                                      }}
                                      style={
                                        isLit && !isMuted
                                          ? {
                                              boxShadow: `0 0 0 1.5px ${scenarioAccent}, 0 8px 20px -8px rgba(22,24,29,0.14)`,
                                            }
                                          : undefined
                                      }
                                      className={cn(
                                        'group relative w-[172px] rounded-2xl bg-white px-3.5 py-3 ring-1 ring-[#16181D]/[0.08] shadow-[0_2px_10px_-3px_rgba(22,24,29,0.06)] transition-all duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] focus-within:ring-[#16181D]/30 focus-within:shadow-[0_6px_18px_-6px_rgba(22,24,29,0.12)]',
                                        isMuted && 'opacity-50 bg-[#F4F3EF] shadow-none',
                                        isDimmed && 'opacity-35',
                                        !parsed.valid && 'ring-rose-700/45 bg-[#FFEBEF]/45',
                                      )}
                                    >
                                      {/* Hover/Focus-only quiet overflow menu */}
                                      <Popover
                                        open={openMenuId === menuKey}
                                        onOpenChange={(isOpen) =>
                                          setOpenMenuId(isOpen ? menuKey : null)
                                        }
                                      >
                                        <PopoverTrigger asChild>
                                          <button
                                            type="button"
                                            aria-label="Step options"
                                            className={cn(
                                              'absolute top-2 right-2 h-6 w-6 inline-flex items-center justify-center rounded-full text-[#474C57] hover:text-[#16181D] hover:bg-[#F4F3EF] transition-opacity cursor-pointer',
                                              openMenuId === menuKey
                                                ? 'opacity-100 bg-[#F4F3EF]'
                                                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
                                            )}
                                          >
                                            <MoreHorizontal className="h-3.5 w-3.5" />
                                          </button>
                                        </PopoverTrigger>
                                        <PopoverContent
                                          align="end"
                                          className="w-56 p-1.5 rounded-2xl text-xs space-y-0.5"
                                        >
                                          {parsed.kind === 'percent' && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                handleUpdateOption(tree.id, row.id, opt.id, {
                                                  pctBase:
                                                    effPctBase === 'remaining'
                                                      ? 'gross'
                                                      : 'remaining',
                                                });
                                              }}
                                              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl hover:bg-[#F4F3EF] text-left cursor-pointer transition-colors"
                                            >
                                              <span className="text-[#474C57]">Apply % to</span>
                                              <span className="font-semibold text-[#16181D]">
                                                {effPctBase === 'remaining'
                                                  ? "What's left"
                                                  : 'Starting total'}
                                              </span>
                                            </button>
                                          )}

                                          <button
                                            type="button"
                                            onClick={() => {
                                              handleUpdateOption(tree.id, row.id, opt.id, {
                                                muted: !opt.muted,
                                              });
                                              setOpenMenuId(null);
                                            }}
                                            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[#16181D] hover:bg-[#F4F3EF] text-left cursor-pointer transition-colors"
                                          >
                                            {opt.muted ? (
                                              <Eye className="h-3.5 w-3.5 text-[#474C57]" />
                                            ) : (
                                              <EyeOff className="h-3.5 w-3.5 text-[#474C57]" />
                                            )}
                                            <span>{opt.muted ? 'Include' : 'Skip'}</span>
                                          </button>

                                          {tree.rows.length > 1 && (
                                            <>
                                              <button
                                                type="button"
                                                disabled={rIdx === 0}
                                                onClick={() =>
                                                  handleMoveLayer(tree.id, row.id, -1)
                                                }
                                                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[#16181D] hover:bg-[#F4F3EF] text-left disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
                                              >
                                                <ArrowUp className="h-3.5 w-3.5 text-[#474C57]" />
                                                <span>Move step up</span>
                                              </button>
                                              <button
                                                type="button"
                                                disabled={rIdx === tree.rows.length - 1}
                                                onClick={() =>
                                                  handleMoveLayer(tree.id, row.id, 1)
                                                }
                                                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[#16181D] hover:bg-[#F4F3EF] text-left disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
                                              >
                                                <ArrowDown className="h-3.5 w-3.5 text-[#474C57]" />
                                                <span>Move step down</span>
                                              </button>
                                            </>
                                          )}

                                          <div className="my-1 border-t border-[#E4E2DC]/80" />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleDeleteOptionOrLayer(tree.id, row.id, opt.id)
                                            }
                                            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-[#FFEBEF] text-rose-700 text-left cursor-pointer transition-colors"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                            <span>
                                              {row.options.length > 1
                                                ? 'Remove variant'
                                                : 'Remove step'}
                                            </span>
                                          </button>
                                        </PopoverContent>
                                      </Popover>

                                      {/* Line 1: Plain Label */}
                                      <input
                                        ref={(el) => registerInputRef(el, `opt-name-${opt.id}`)}
                                        type="text"
                                        value={opt.name}
                                        onChange={(e) =>
                                          handleUpdateOption(tree.id, row.id, opt.id, {
                                            name: e.target.value,
                                          })
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            inputRefs.current
                                              .get(`opt-expr-${opt.id}`)
                                              ?.focus();
                                          }
                                        }}
                                        placeholder={
                                          rIdx === 0
                                            ? 'Starting amount'
                                            : row.options.length > 1
                                              ? 'Variant name'
                                              : 'Step name'
                                        }
                                        aria-label="Step label"
                                        className="w-full pr-6 bg-transparent font-sans text-[12.5px] font-medium text-[#474C57] placeholder:text-[#656B78]/75 focus:outline-none truncate"
                                      />

                                      {/* Line 2: Operation + Value */}
                                      <input
                                        ref={(el) => registerInputRef(el, `opt-expr-${opt.id}`)}
                                        type="text"
                                        inputMode="decimal"
                                        value={opt.expr}
                                        onChange={(e) =>
                                          handleUpdateOption(tree.id, row.id, opt.id, {
                                            expr: e.target.value,
                                          })
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            const nextRow = tree.rows[rIdx + 1];
                                            if (nextRow && nextRow.options.length > 0) {
                                              const nextOpt =
                                                nextRow.options[
                                                  Math.min(optIdx, nextRow.options.length - 1)
                                                ];
                                              inputRefs.current
                                                .get(`opt-expr-${nextOpt.id}`)
                                                ?.focus();
                                            } else {
                                              handleAddNextLayer(tree.id);
                                            }
                                          }
                                        }}
                                        placeholder={rIdx === 0 ? '0' : '-0 or -0%'}
                                        aria-label="Step amount or formula"
                                        className={cn(
                                          'w-full mt-1 bg-transparent font-mono tabular-nums text-[17px] font-medium placeholder:text-[#656B78]/50 focus:outline-none',
                                          valueTone,
                                        )}
                                      />

                                      {/* Quiet computed result for % or math formulas (or Skipped indicator) */}
                                      {isMuted ? (
                                        <div className="mt-1 text-xs font-medium text-[#656B78]">
                                          Skipped
                                        </div>
                                      ) : (
                                        subHint && (
                                          <div className="mt-1 text-xs font-sans tabular-nums text-[#656B78] truncate">
                                            {subHint}
                                          </div>
                                        )
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Quiet fill-less "+" that smoothly morphs into a tonal pill with "Add variant" on hover */}
                              <button
                                type="button"
                                onClick={() => handleAddAlternative(tree.id, row.id)}
                                title="Branch this step with another variant to compare"
                                aria-label="Add variant to this step"
                                className="group/addvar absolute left-full ml-2.5 h-8 px-2 hover:px-3 focus-visible:px-3 rounded-full bg-transparent hover:bg-[#F4F3EF] focus-visible:bg-[#F4F3EF] text-xs font-medium text-[#656B78]/65 hover:text-[#16181D] focus-visible:text-[#16181D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16181D]/20 inline-flex items-center whitespace-nowrap transition-[background-color,color,padding] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] cursor-pointer"
                              >
                                <Plus className="h-4 w-4 shrink-0" />
                                <span className="inline-grid grid-cols-[0fr] group-hover/addvar:grid-cols-[1fr] group-focus-visible/addvar:grid-cols-[1fr] transition-[grid-template-columns] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]">
                                  <span className="overflow-hidden opacity-0 -translate-x-1 group-hover/addvar:opacity-100 group-hover/addvar:translate-x-0 group-focus-visible/addvar:opacity-100 group-focus-visible/addvar:translate-x-0 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]">
                                    <span className="pl-1.5">Add variant</span>
                                  </span>
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {/* Bottom Stem + Add Step Pill */}
                      <div className="flex flex-col items-center">
                        <div className="h-7 w-[1.5px] bg-[#D4D1C8]" />
                        <button
                          type="button"
                          onClick={() => handleAddNextLayer(tree.id)}
                          title="Add next step below"
                          aria-label="Add next step below"
                          className="h-8 px-3.5 rounded-full bg-[#F4F3EF] text-[12.5px] font-semibold text-[#16181D] hover:bg-[#ECEAE4] inline-flex items-center gap-1.5 transition-all duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5 text-[#474C57]" />
                          <span>Add step</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Plain-language tip + 1-click Example when board is blank */}
              {isBlankState && (
                <div className="relative z-10 mt-8 rounded-2xl bg-[#F4F3EF] px-5 py-4 max-w-md text-center space-y-3">
                  <p className="text-[13px] text-[#474C57] leading-relaxed">
                    Enter a starting number, then press{' '}
                    <span className="font-semibold text-[#16181D]">Enter</span> to add steps using{' '}
                    <span className="font-mono text-xs text-[#16181D]">+</span>,{' '}
                    <span className="font-mono text-xs text-[#16181D]">-</span>,{' '}
                    <span className="font-mono text-xs text-[#16181D]">%</span>, or math like{' '}
                    <span className="font-mono text-xs text-[#16181D]">a/b</span>. Use{' '}
                    <span className="font-semibold text-[#16181D]">Add variant</span> to branch a
                    step, or <span className="font-semibold text-[#16181D]">New scenario</span> to
                    compare paths side by side.
                  </p>
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    className="inline-flex items-center gap-1.5 h-8 px-4 rounded-full bg-white text-[12.5px] font-semibold text-[#16181D] shadow-[0_1px_4px_rgba(22,24,29,0.08)] hover:bg-[#ECEAE4] transition-all duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#0369A1]" />
                    <span>Try example</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Open Porcelain Summary & Comparison Panel */}
          <aside
            className="min-h-0 flex flex-col bg-[#FCFCFA] overflow-hidden"
            aria-label="Final result comparison"
          >
            {/* Top Summary Card & Controls */}
            <div className="px-6 pt-5 pb-4 space-y-3.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-sans text-sm font-semibold tracking-[-0.01em] text-[#16181D]">
                  Final result
                </h2>

                <div className="flex items-center gap-2">
                  {computed.outcomes.length > 1 && (
                    <SegmentedControl
                      size="xs"
                      ariaLabel="Sort outcomes"
                      value={sortByAmount ? 'amount' : 'path'}
                      onValueChange={(val) => setSortByAmount(val === 'amount')}
                      options={[
                        { value: 'path', label: 'By path' },
                        { value: 'amount', label: 'By amount' },
                      ]}
                    />
                  )}
                  {effectivePinnedKey && (
                    <button
                      type="button"
                      onClick={() => setPinnedComboKey(null)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-[#F4F3EF] text-xs font-medium text-[#474C57] hover:bg-[#ECEAE4] hover:text-[#16181D] cursor-pointer transition-colors"
                    >
                      <PinOff className="h-3 w-3" />
                      <span>Unpin</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Focal Result Container (M3 Pastel Wash) */}
              <div className={cn('rounded-2xl p-4 transition-colors duration-250', resultCardTone)}>
                {computed.outcomes.length <= 1 ? (
                  <div className="space-y-1">
                    <div
                      className={cn(
                        'font-sans text-3xl leading-[1.1] font-bold tabular-nums tracking-[-0.03em]',
                        (singleOutcome?.running ?? 0) < 0
                          ? 'text-rose-700'
                          : hasAnyEnteredValue
                            ? 'text-emerald-800'
                            : 'text-[#16181D]',
                      )}
                    >
                      {formatCurrency(singleOutcome?.running ?? 0, baseCurrency)}
                    </div>
                    {(singleOutcome?.grossInflow ?? 0) > 0 && (
                      <p className="text-[12.5px] font-medium tabular-nums text-[#16181D]/75">
                        {singleOutcome!.keptPct.toFixed(0)}% of{' '}
                        {formatCompactCurrency(singleOutcome!.grossInflow, baseCurrency)} left
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Overall Range Readout across ALL scenarios */}
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={cn(
                          'font-sans text-[23px] leading-tight font-bold tabular-nums tracking-[-0.022em]',
                          computed.finalMax < 0 ? 'text-rose-700' : 'text-[#16181D]',
                        )}
                      >
                        {Math.abs(computed.finalMax - computed.finalMin) < 0.01
                          ? formatCompactCurrency(computed.finalMax, baseCurrency)
                          : `${formatCompactCurrency(computed.finalMin, baseCurrency)} – ${formatCompactCurrency(computed.finalMax, baseCurrency)}`}
                      </span>
                      <span className="text-xs font-semibold text-[#16181D]/75 tabular-nums shrink-0">
                        {computed.totalCombinations} paths
                      </span>
                    </div>

                    {/* Shared Horizontal Range Axis */}
                    <div className="pt-1.5 pb-0.5 px-1">
                      <div
                        className="relative w-full"
                        style={{ height: `${22 + maxDotLane * 11}px` }}
                      >
                        <div className="absolute left-0 right-0 bottom-2.5 h-[1.5px] bg-[#16181D]/15 rounded-full" />
                        <div className="absolute left-0 bottom-1.5 h-2.5 w-[1.5px] bg-[#16181D]/20 rounded-full" />
                        <div className="absolute right-0 bottom-1.5 h-2.5 w-[1.5px] bg-[#16181D]/20 rounded-full" />

                        {rangeDots.map(({ outcome, lane }) => {
                          const isPinned = effectivePinnedKey === outcome.globalKey;
                          const isHovered = hoveredComboKey === outcome.globalKey;
                          const matchesHoveredOpt = hoveredOptId
                            ? outcome.picks.some(p => p.optId === hoveredOptId)
                            : false;
                          const matchesHoveredTree =
                            !activeTraceKey && !hoveredOptId && hoveredTreeId === outcome.treeId;
                          const isLit =
                            isHovered ||
                            isPinned ||
                            (!activeTraceKey && (matchesHoveredOpt || matchesHoveredTree));
                          const isDimmed =
                            (Boolean(activeTraceKey) && !isHovered && !isPinned) ||
                            (Boolean(!activeTraceKey && hoveredOptId) && !matchesHoveredOpt) ||
                            (Boolean(!activeTraceKey && !hoveredOptId && hoveredTreeId) &&
                              !matchesHoveredTree);

                          const accent =
                            outcome.running < 0
                              ? '#BE123C'
                              : getScenarioAccent(outcome.treeIndex, multiScenario);

                          const diverging = outcome.picks
                            .filter(p => p.isMulti)
                            .map(p => p.optName)
                            .join(' · ');
                          const tooltipLabel = multiScenario
                            ? diverging
                              ? `${outcome.treeName} · ${diverging}`
                              : outcome.treeName
                            : diverging || 'Path';

                          return (
                            <button
                              key={outcome.globalKey}
                              type="button"
                              onMouseEnter={() => setHoveredComboKey(outcome.globalKey)}
                              onMouseLeave={() => {
                                if (hoveredComboKey === outcome.globalKey) setHoveredComboKey(null);
                              }}
                              onClick={() =>
                                setPinnedComboKey(prev =>
                                  prev === outcome.globalKey ? null : outcome.globalKey,
                                )
                              }
                              title={`${tooltipLabel}: ${formatCurrency(outcome.running, baseCurrency)}`}
                              aria-label={`${tooltipLabel}: ${formatCurrency(outcome.running, baseCurrency)}`}
                              style={{
                                left: `${outcome.rangePositionPct}%`,
                                bottom: `${6 + lane * 11}px`,
                                borderColor: accent,
                                backgroundColor: isLit ? accent : '#FFFFFF',
                              }}
                              className={cn(
                                'absolute -translate-x-1/2 h-3 w-3 rounded-full border-2 transition-all cursor-pointer focus:outline-none',
                                isLit ? 'scale-125 z-20' : 'z-10 hover:scale-110',
                                isPinned && 'ring-2 ring-[#16181D]/25',
                                isDimmed && 'opacity-20',
                              )}
                            />
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between text-xs font-sans font-medium tabular-nums text-[#16181D]/75">
                        <span>{formatCompactCurrency(computed.finalMin, baseCurrency)}</span>
                        <span>{formatCompactCurrency(computed.finalMax, baseCurrency)}</span>
                      </div>
                    </div>

                    {/* Scenario Legend (only when >= 2 scenarios exist; hover to isolate) */}
                    {multiScenario && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                        {trees.map((tree, tIdx) => {
                          const accent = getScenarioAccent(tIdx, true);
                          const name = tree.name.trim() || getFallbackScenarioName(tIdx);
                          const active = hoveredTreeId === tree.id;
                          return (
                            <button
                              key={tree.id}
                              type="button"
                              onMouseEnter={() => setHoveredTreeId(tree.id)}
                              onMouseLeave={() => {
                                if (hoveredTreeId === tree.id) setHoveredTreeId(null);
                              }}
                              className={cn(
                                'inline-flex items-center gap-1.5 text-xs font-medium text-[#16181D]/80 hover:text-[#16181D] transition-opacity cursor-pointer',
                                hoveredTreeId && !active && 'opacity-40',
                              )}
                            >
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: accent }}
                              />
                              <span>{name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Outcomes / Steps Breakdown List */}
            <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-5">
              {computed.truncated && (
                <p className="mb-2.5 px-3 py-2 rounded-xl bg-[#F4F3EF] text-xs text-[#474C57]">
                  Showing first {computed.outcomes.length} of {computed.totalCombinations} paths.
                  Skip variants via ⋯ to narrow down.
                </p>
              )}

              {computed.outcomes.length <= 1 ? (
                <div className="space-y-3">
                  {(singleOutcome?.operations.length ?? 0) > 0 && (
                    <div className="space-y-1">
                      {singleOutcome!.operations.map((op) => (
                        <div
                          key={`${op.rowId}-${op.optId}`}
                          onMouseEnter={() => setHoveredOptId(op.optId)}
                          onMouseLeave={() => {
                            if (hoveredOptId === op.optId) setHoveredOptId(null);
                          }}
                          className={cn(
                            'flex items-baseline justify-between gap-3 py-2.5 px-3 rounded-xl transition-colors duration-150',
                            hoveredOptId === op.optId ? 'bg-[#F4F3EF]' : 'hover:bg-[#F4F3EF]/75',
                          )}
                        >
                          <span className="text-[13px] font-medium text-[#474C57] truncate">
                            {op.name}
                          </span>
                          <div className="flex items-baseline gap-2 shrink-0 tabular-nums">
                            {op.kind === 'percent' && (
                              <span className="text-xs font-mono text-[#656B78]">
                                {op.expr}
                              </span>
                            )}
                            <span
                              className={cn(
                                'text-[13.5px] font-semibold font-sans',
                                op.delta > 0 ? 'text-emerald-700' : 'text-[#16181D]',
                              )}
                            >
                              {formatSignedCompact(op.delta, baseCurrency)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {!hasAnyEnteredValue && (
                    <p className="px-1 text-[12.5px] text-[#656B78] leading-relaxed">
                      Hover any step on the canvas once you add values to see the running total
                      along its connectors.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {displayedOutcomes.map((outcome) => {
                    const divergingPicks = outcome.picks.filter(p => p.isMulti);
                    const divergingLabel = divergingPicks.map(p => p.optName).join(' · ');
                    const pathTitle = multiScenario
                      ? divergingLabel
                        ? `${outcome.treeName} · ${divergingLabel}`
                        : outcome.treeName
                      : divergingLabel || outcome.treeName;

                    const opsLine = outcome.operations
                      .map(op => op.expr)
                      .join('  ');

                    const isPinned = effectivePinnedKey === outcome.globalKey;
                    const isHovered = hoveredComboKey === outcome.globalKey;
                    const matchesHoveredOpt = hoveredOptId
                      ? outcome.picks.some(p => p.optId === hoveredOptId)
                      : false;
                    const matchesHoveredTree =
                      !activeTraceKey && !hoveredOptId && hoveredTreeId === outcome.treeId;
                    const isLit =
                      isHovered ||
                      isPinned ||
                      (!activeTraceKey && (matchesHoveredOpt || matchesHoveredTree));
                    const isDimmed =
                      (Boolean(activeTraceKey) && !isHovered && !isPinned) ||
                      (Boolean(!activeTraceKey && hoveredOptId) && !matchesHoveredOpt) ||
                      (Boolean(!activeTraceKey && !hoveredOptId && hoveredTreeId) &&
                        !matchesHoveredTree);
                    const isNeg = outcome.running < 0;

                    const showDelta = Boolean(pinnedOutcome && !isPinned && isHovered);
                    const deltaVsPinned = pinnedOutcome
                      ? outcome.running - pinnedOutcome.running
                      : 0;

                    const accent = isNeg
                      ? '#BE123C'
                      : getScenarioAccent(outcome.treeIndex, multiScenario);

                    return (
                      <button
                        key={outcome.globalKey}
                        type="button"
                        onMouseEnter={() => setHoveredComboKey(outcome.globalKey)}
                        onMouseLeave={() => {
                          if (hoveredComboKey === outcome.globalKey) setHoveredComboKey(null);
                        }}
                        onClick={() =>
                          setPinnedComboKey(prev =>
                            prev === outcome.globalKey ? null : outcome.globalKey,
                          )
                        }
                        className={cn(
                          'w-full text-left py-2.5 px-3 rounded-xl transition-all duration-150 cursor-pointer space-y-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16181D]/20',
                          isLit ? 'bg-[#F4F3EF]' : 'hover:bg-[#F4F3EF]/75',
                          isDimmed && 'opacity-35',
                        )}
                      >
                        {/* Primary line: scenario + path + final amount */}
                        <div className="flex items-baseline justify-between gap-3">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isPinned ? (
                              <Pin className="h-3.5 w-3.5 shrink-0 text-[#16181D]" />
                            ) : multiScenario ? (
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: accent }}
                              />
                            ) : null}
                            <span className="text-[13px] font-semibold text-[#16181D] truncate">
                              {pathTitle}
                            </span>
                          </div>

                          <div className="flex items-baseline gap-2 shrink-0 font-sans tabular-nums">
                            {showDelta && (
                              <span className="text-xs font-medium text-[#656B78]">
                                {formatSignedCompact(deltaVsPinned, baseCurrency)}
                              </span>
                            )}
                            <span
                              className={cn(
                                'text-sm font-bold',
                                isNeg ? 'text-rose-700' : 'text-[#16181D]',
                              )}
                            >
                              {formatCompactCurrency(outcome.running, baseCurrency)}
                            </span>
                            {outcome.grossInflow > 0 && (
                              <span className="text-xs font-medium text-[#656B78] w-8 text-right">
                                {outcome.keptPct.toFixed(0)}%
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Secondary quiet operations chain */}
                        {opsLine && (
                          <div className="text-xs font-mono tabular-nums text-[#656B78] truncate">
                            {opsLine}
                          </div>
                        )}

                        {/* Thin shared range track showing relative position */}
                        <div className="relative h-[3px] w-full rounded-full bg-[#16181D]/10 overflow-hidden">
                          <div
                            className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-180"
                            style={{
                              width: `${Math.max(4, outcome.rangePositionPct)}%`,
                              backgroundColor: accent,
                              opacity: isLit ? 1 : 0.5,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {computed.outcomes.length > INITIAL_VISIBLE_OUTCOMES && (
                <div className="pt-3 pb-1 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllOutcomes(prev => !prev)}
                    className="inline-flex items-center h-8 px-3.5 rounded-full bg-[#F4F3EF] text-xs font-semibold text-[#16181D] hover:bg-[#ECEAE4] transition-colors cursor-pointer"
                  >
                    {showAllOutcomes
                      ? `Show first ${INITIAL_VISIBLE_OUTCOMES}`
                      : `Show all ${computed.outcomes.length} paths`}
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}
