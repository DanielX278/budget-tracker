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
  ArrowUpDown,
  Copy,
  GitBranch,
  Bookmark,
  BookmarkPlus,
  Shuffle,
  Replace,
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
  QuickCalcCadence,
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

const INITIAL_VISIBLE_OUTCOMES = 24;

// Restrained accent tokens used subtly to distinguish trees only when >= 2 trees exist
const TREE_ACCENTS = [
  'var(--foreground)',
  'var(--chart-2)',
  'var(--chart-1)',
  'var(--chart-3)',
  'var(--chart-5)',
  'var(--chart-4)',
];

function getTreeAccent(index: number, multiTree: boolean): string {
  if (!multiTree) return 'var(--foreground)';
  return TREE_ACCENTS[index % TREE_ACCENTS.length];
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

function isGenericFlowName(name: string): boolean {
  const trimmed = name.trim();
  return !trimmed || /^Flow [A-Z]( \(Copy\))*$/i.test(trimmed);
}

export function QuickCalcOverlay({
  open,
  onOpenChange,
  baseCurrency,
  state,
  onStateChange,
}: QuickCalcOverlayProps) {
  const { trees, cadenceEnabled, targetPeriod } = state;
  const multiTree = trees.length > 1;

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

  // Saved computations & flows (explicitly saved; board still starts blank on reload)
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
        mode === 'flow' && targetTree && !isGenericFlowName(targetTree.name)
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
        toast.success(`Saved flow "${saved.name}"`);
      } else {
        const { saved, library } = saveQuickCalcComputation(state, chosenName);
        setSavedLibrary(library);
        setSavePopoverOpen(false);
        toast.success(`Saved computation "${saved.name}"`);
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
      onStateChange(cloneQuickCalcStateWithFreshIds(item.state));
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
          trees: [clonedTree],
        }));
        toast.success(`Loaded flow "${item.name}"`);
      } else {
        onStateChange(prev => ({
          ...prev,
          trees: [...prev.trees, clonedTree],
        }));
        toast.success(`Added flow "${item.name}" to board`);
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
  const boardRef = useRef<HTMLDivElement | null>(null);
  const blockRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [edges, setEdges] = useState<ConnectorEdge[]>([]);
  const [boardSize, setBoardSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const computed = useMemo(
    () =>
      computeMultiTreeQuickCalc(trees, {
        cadenceEnabled,
        targetPeriod,
      }),
    [trees, cadenceEnabled, targetPeriod],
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

  // Measure block positions per tree via layout offsets (immune to dialog zoom animations and scrolling)
  const measureConnectors = useCallback(() => {
    const board = boardRef.current;
    if (!board) return;
    const nextEdges: ConnectorEdge[] = [];

    for (const tree of trees) {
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
    setEdges(nextEdges);
  }, [trees]);

  useLayoutEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(measureConnectors);
    return () => cancelAnimationFrame(raf);
  }, [open, trees, cadenceEnabled, measureConnectors]);

  useEffect(() => {
    if (!open) return;
    const board = boardRef.current;
    if (!board || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureConnectors());
    ro.observe(board);
    return () => ro.disconnect();
  }, [open, measureConnectors]);

  const updateTrees = useCallback(
    (updater: (prev: QuickCalcTree[]) => QuickCalcTree[]) => {
      onStateChange(prev => ({
        ...prev,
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
    onStateChange({
      trees: [createBlankQuickCalcTree(0)],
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
      trees: createSampleQuickCalcTrees(),
    }));
  }, [onStateChange]);

  const handleAddTree = useCallback(() => {
    updateTrees(prev => {
      const nextTree = createBlankQuickCalcTree(prev.length);
      const firstOptId = nextTree.rows[0]?.options[0]?.id;
      if (firstOptId) {
        focusTargetIdRef.current = `opt-name-${firstOptId}`;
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
      focusTargetIdRef.current = `opt-name-${newOptId}`;
      updateTreeRows(treeId, prev => [
        ...prev,
        {
          id: newRowId,
          label: '',
          kind: prev.length === 0 ? 'inflow' : 'outflow',
          pctBase: 'remaining',
          cadence: targetPeriod,
          options: [{ id: newOptId, name: '', expr: '' }],
        },
      ]);
    },
    [targetPeriod, updateTreeRows],
  );

  const handleAddAlternative = useCallback(
    (treeId: string, rowId: string) => {
      const newOptId = createQuickCalcId('opt');
      focusTargetIdRef.current = `opt-name-${newOptId}`;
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

  const focusIfTargeted = useCallback((el: HTMLInputElement | null, targetId: string) => {
    if (el && focusTargetIdRef.current === targetId) {
      focusTargetIdRef.current = null;
      requestAnimationFrame(() => el.focus());
    }
  }, []);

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-w-[96vw] sm:max-w-[min(96vw,78rem)] lg:max-w-[min(96vw,88rem)] h-[86vh] max-h-[840px] p-0 gap-0 flex flex-col overflow-hidden">
        {/* Minimal Header */}
        <DialogHeader className="px-5 py-3 border-b border-border bg-background shrink-0 text-left">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-7">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <DialogTitle className="text-sm font-semibold tracking-tight">
                Quick Calc
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Scratchpad · blank on reload
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs"
                onClick={handleAddTree}
                title="Add another independent flow tree with its own starting point"
              >
                <GitBranch className="h-3.5 w-3.5 mr-1 text-muted-foreground" />
                New flow
              </Button>

              <SegmentedControl
                size="xs"
                ariaLabel="Period mode"
                value={cadenceEnabled ? 'cadence' : 'single'}
                onValueChange={(val) =>
                  onStateChange(prev => ({
                    ...prev,
                    cadenceEnabled: val === 'cadence',
                  }))
                }
                options={[
                  { value: 'single', label: 'Single' },
                  { value: 'cadence', label: 'Mo / Yr' },
                ]}
              />

              {cadenceEnabled && (
                <SegmentedControl
                  size="xs"
                  ariaLabel="Target display period"
                  value={targetPeriod}
                  onValueChange={(val) =>
                    onStateChange(prev => ({
                      ...prev,
                      targetPeriod: val as QuickCalcCadence,
                    }))
                  }
                  options={[
                    { value: 'monthly', label: '/mo' },
                    { value: 'yearly', label: '/yr' },
                  ]}
                />
              )}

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
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isBlankState}
                    className="h-7 px-2.5 text-xs"
                    title={
                      isBlankState
                        ? 'Enter values to save a computation or flow'
                        : 'Save this computation or a flow to load later'
                    }
                  >
                    <BookmarkPlus className="h-3.5 w-3.5 mr-1 text-muted-foreground" />
                    Save
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 p-3 text-xs space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">Save for later</span>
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
                          if (targetTree && !isGenericFlowName(targetTree.name) && !saveNameInput.trim()) {
                            setSaveNameInput(targetTree.name.trim());
                          }
                        }
                      }}
                      options={[
                        { value: 'computation', label: 'Computation' },
                        { value: 'flow', label: 'Flow' },
                      ]}
                    />
                  </div>

                  {saveMode === 'flow' && trees.length > 1 && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-muted-foreground">Which flow</span>
                      <div className="flex flex-wrap gap-1.5">
                        {trees.map((t, idx) => {
                          const selected = (saveFlowTreeId || trees[0]?.id) === t.id;
                          const label =
                            t.name.trim() || `Flow ${String.fromCharCode(65 + (idx % 26))}`;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                setSaveFlowTreeId(t.id);
                                if (!isGenericFlowName(t.name)) {
                                  setSaveNameInput(t.name.trim());
                                }
                              }}
                              className={cn(
                                'inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] transition-colors cursor-pointer',
                                selected
                                  ? 'border-foreground/40 bg-secondary text-foreground font-medium'
                                  : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted/50',
                              )}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: getTreeAccent(idx, true) }}
                              />
                              <span className="truncate max-w-[110px]">{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleSaveSubmit} className="space-y-2">
                    <div className="space-y-1">
                      <label
                        htmlFor="quick-calc-save-name"
                        className="text-[11px] text-muted-foreground"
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
                          className="flex-1 min-w-0 h-7 rounded-md border border-input bg-background px-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-ring"
                        />
                        <button
                          type="button"
                          onClick={() => setSuggestedSaveName(rollSuggestedName(saveMode))}
                          title="Generate another random name"
                          aria-label="Generate another random name"
                          className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-md border border-input text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                        >
                          <Shuffle className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {!saveNameInput.trim() && (
                        <p className="text-[11px] text-muted-foreground/80">
                          Leave blank to name it{' '}
                          <span className="text-foreground/90 font-medium">
                            {suggestedSaveName}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-muted-foreground">
                        {saveMode === 'flow'
                          ? 'Saves 1 flow to reuse'
                          : `Saves ${trees.length === 1 ? 'entire board' : `all ${trees.length} flows`}`}
                      </span>
                      <Button type="submit" size="sm" className="h-7 px-3 text-xs">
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
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    title="Load a saved computation or flow"
                  >
                    <Bookmark className="h-3.5 w-3.5 mr-1 text-muted-foreground" />
                    <span>Saved</span>
                    {totalSavedCount > 0 && (
                      <span className="ml-1.5 inline-flex items-center justify-center rounded-full bg-secondary px-1.5 text-[10px] font-mono tabular-nums text-foreground">
                        {totalSavedCount}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="w-80 max-h-[65vh] overflow-y-auto p-2 text-xs space-y-2.5"
                >
                  {totalSavedCount === 0 ? (
                    <div className="px-2 py-4 text-center space-y-1">
                      <p className="font-medium text-foreground">No saved items yet</p>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Quick Calc starts blank when you reload the app. Use{' '}
                        <span className="font-medium text-foreground">Save</span> to keep a
                        computation or flow and load it back anytime.
                      </p>
                    </div>
                  ) : (
                    <>
                      {savedLibrary.computations.length > 0 && (
                        <div className="space-y-1">
                          <div className="px-2 pt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                            Computations
                          </div>
                          <div className="space-y-0.5">
                            {savedLibrary.computations.map((item) => {
                              const summary = computeMultiTreeQuickCalc(item.state.trees, {
                                cadenceEnabled: item.state.cadenceEnabled,
                                targetPeriod: item.state.targetPeriod,
                              });
                              const flowCount = item.state.trees.length;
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
                                  className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-accent cursor-pointer transition-colors"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="font-medium text-foreground truncate">
                                      {item.name}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground truncate">
                                      {flowCount} {flowCount === 1 ? 'flow' : 'flows'} ·{' '}
                                      {summary.totalCombinations}{' '}
                                      {summary.totalCombinations === 1 ? 'option' : 'options'}
                                      {item.state.cadenceEnabled
                                        ? ` · /${item.state.targetPeriod === 'yearly' ? 'yr' : 'mo'}`
                                        : ''}
                                      {timeLabel ? ` · ${timeLabel}` : ''}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => handleDeleteSavedComputation(item, e)}
                                    title="Delete saved computation"
                                    aria-label={`Delete saved computation ${item.name}`}
                                    className="h-6 w-6 shrink-0 inline-flex items-center justify-center rounded text-muted-foreground opacity-50 group-hover:opacity-100 hover:text-destructive hover:bg-destructive/10 cursor-pointer"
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
                          <div className="px-2 pt-0.5 flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                            <span>Flows</span>
                            <span className="normal-case font-normal tracking-normal text-[10px]">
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
                                  className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-accent cursor-pointer transition-colors"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="font-medium text-foreground truncate">
                                      {item.name}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground truncate">
                                      {stepCount} {stepCount === 1 ? 'step' : 'steps'} ·{' '}
                                      {summary.totalCombinations}{' '}
                                      {summary.totalCombinations === 1 ? 'option' : 'options'}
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
                                        title="Replace current board with only this flow"
                                        aria-label={`Replace board with flow ${item.name}`}
                                        className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground opacity-50 group-hover:opacity-100 hover:text-foreground hover:bg-muted cursor-pointer"
                                      >
                                        <Replace className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => handleDeleteSavedFlow(item, e)}
                                      title="Delete saved flow"
                                      aria-label={`Delete saved flow ${item.name}`}
                                      className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground opacity-50 group-hover:opacity-100 hover:text-destructive hover:bg-destructive/10 cursor-pointer"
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

              {isBlankState && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                  onClick={handleLoadSample}
                >
                  Example
                </Button>
              )}

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={handleReset}
                title="Clear board"
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                Reset
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Split Side-by-Side Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1.7fr)_minmax(310px,1fr)] divide-y lg:divide-y-0 lg:divide-x divide-border overflow-hidden">
          {/* LEFT: Miro-style Top-to-Bottom Dot-Grid Canvas (supports multiple independent trees) */}
          <div
            className="min-h-0 overflow-auto bg-background"
            style={{
              backgroundImage:
                'radial-gradient(color-mix(in oklch, var(--border) 90%, transparent) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          >
            <div
              ref={boardRef}
              className="relative min-w-full min-h-full px-10 py-8 flex flex-col items-center justify-start"
            >
              {/* Dynamic SVG Flow Connectors (strictly intra-tree) */}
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
                      ? getTreeAccent(Math.max(0, treeIdx), multiTree)
                      : 'var(--border)';

                    return (
                      <path
                        key={edge.id}
                        d={d}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isHighlighted ? 1.75 : 1.25}
                        strokeOpacity={isDimmed ? 0.2 : 1}
                        className="transition-[stroke,stroke-opacity,stroke-width] duration-150"
                      />
                    );
                  })}
                </svg>
              )}

              {/* Side-by-side Independent Flow Trees */}
              <div className="relative z-10 flex items-start justify-center gap-12 min-w-max mx-auto">
                {trees.map((tree, tIdx) => {
                  const treeAccent = getTreeAccent(tIdx, multiTree);
                  const isOtherTreeTraced =
                    Boolean(activeTraceOutcome && activeTraceOutcome.treeId !== tree.id) ||
                    Boolean(!activeTraceOutcome && hoveredTreeId && hoveredTreeId !== tree.id);

                  return (
                    <div
                      key={tree.id}
                      className={cn(
                        'flex flex-col items-center transition-opacity duration-150',
                        tIdx > 0 && 'pl-12 border-l border-dashed border-border/60',
                        isOtherTreeTraced && 'opacity-35',
                      )}
                    >
                      {/* Quiet Editable Tree Header (shown when >= 2 trees exist) */}
                      {multiTree && (
                        <div className="group/tree mb-5 flex items-center gap-2 px-1">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: treeAccent }}
                          />
                          <input
                            type="text"
                            value={tree.name}
                            onChange={(e) => handleRenameTree(tree.id, e.target.value)}
                            placeholder={`Flow ${String.fromCharCode(65 + (tIdx % 26))}`}
                            aria-label="Flow tree name"
                            className="w-28 bg-transparent text-xs font-medium text-foreground placeholder:text-muted-foreground/50 focus:outline-none text-center"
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
                                aria-label="Flow options"
                                className={cn(
                                  'h-5 w-5 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-opacity cursor-pointer',
                                  openMenuId === `tree:${tree.id}`
                                    ? 'opacity-100'
                                    : 'opacity-40 group-hover/tree:opacity-100 focus-visible:opacity-100',
                                )}
                              >
                                <MoreHorizontal className="h-3.5 w-3.5" />
                              </button>
                            </PopoverTrigger>
                            <PopoverContent align="center" className="w-44 p-1.5 text-xs space-y-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  openSavePopover({ mode: 'flow', treeId: tree.id })
                                }
                                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-sm hover:bg-accent text-left cursor-pointer"
                              >
                                <BookmarkPlus className="h-3.5 w-3.5 text-muted-foreground" />
                                <span>Save flow</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDuplicateTree(tree.id)}
                                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-sm hover:bg-accent text-left cursor-pointer"
                              >
                                <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                                <span>Duplicate flow</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTree(tree.id)}
                                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-sm hover:bg-destructive/10 text-destructive text-left cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Remove flow</span>
                              </button>
                            </PopoverContent>
                          </Popover>
                        </div>
                      )}

                      {/* Layers Top-to-Bottom inside this Tree */}
                      <div className="flex flex-col items-center gap-9">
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
                              {/* Quiet running total on the left side when tracing this tree */}
                              {tracedStep && hasAnyEnteredValue && (
                                <div className="pointer-events-none hidden sm:flex items-center absolute right-full mr-3 whitespace-nowrap text-[11px] font-mono tabular-nums text-muted-foreground">
                                  <span className="mr-1 opacity-60">→</span>
                                  <span
                                    className={cn(tracedStep.running < 0 && 'text-destructive')}
                                  >
                                    {formatCompactCurrency(tracedStep.running, baseCurrency)}
                                  </span>
                                </div>
                              )}

                              {/* Peer Blocks in This Layer */}
                              <div className="flex items-stretch justify-center gap-3.5">
                                {row.options.map((opt) => {
                                  const parsed = parseSmartQuickCalcInput(opt.expr, row.kind);
                                  const effPctBase = opt.pctBase ?? row.pctBase;
                                  const effCadence = opt.cadence ?? row.cadence;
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
                                    ? 'text-destructive'
                                    : parsed.isEmpty
                                      ? 'text-foreground'
                                      : parsed.kind === 'inflow'
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : parsed.kind === 'percent'
                                          ? 'text-amber-700 dark:text-amber-400'
                                          : 'text-foreground';

                                  const subHint = (() => {
                                    if (parsed.isEmpty || !parsed.valid || isMuted) return null;
                                    if (parsed.kind === 'percent') {
                                      const impact =
                                        sampleTrace && Math.abs(sampleTrace.delta) > 0.005
                                          ? formatSignedCompact(sampleTrace.delta, baseCurrency)
                                          : null;
                                      const baseLabel = effPctBase === 'gross' ? 'gross' : 'rem';
                                      return impact
                                        ? `${impact} · ${baseLabel}`
                                        : `% of ${baseLabel}`;
                                    }
                                    if (parsed.isFormula) {
                                      const signed = parsed.sign * parsed.value;
                                      return `= ${formatSignedCompact(signed, baseCurrency)}`;
                                    }
                                    if (cadenceEnabled && effCadence !== targetPeriod) {
                                      return `/${effCadence === 'yearly' ? 'yr' : 'mo'}`;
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
                                          ? { borderColor: treeAccent }
                                          : undefined
                                      }
                                      className={cn(
                                        'group relative w-[160px] rounded-xl border bg-card px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all duration-150 focus-within:border-foreground/40 focus-within:shadow-sm',
                                        isMuted && 'opacity-40 border-dashed',
                                        isLit && !isMuted && 'ring-1 ring-foreground/10 shadow-sm',
                                        isDimmed && 'opacity-35',
                                        !parsed.valid && 'border-destructive/70',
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
                                            aria-label="Block options"
                                            className={cn(
                                              'absolute top-1.5 right-1.5 h-5 w-5 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-opacity cursor-pointer',
                                              openMenuId === menuKey
                                                ? 'opacity-100'
                                                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
                                            )}
                                          >
                                            <MoreHorizontal className="h-3.5 w-3.5" />
                                          </button>
                                        </PopoverTrigger>
                                        <PopoverContent
                                          align="end"
                                          className="w-48 p-1.5 text-xs space-y-0.5"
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
                                              className="w-full flex items-center justify-between px-2 py-1.5 rounded-sm hover:bg-accent text-left cursor-pointer"
                                            >
                                              <span>Calculate on</span>
                                              <span className="font-mono text-[11px] text-muted-foreground">
                                                {effPctBase === 'remaining' ? 'remaining' : 'gross'}
                                              </span>
                                            </button>
                                          )}

                                          {cadenceEnabled && parsed.kind !== 'percent' && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                handleUpdateOption(tree.id, row.id, opt.id, {
                                                  cadence:
                                                    effCadence === 'monthly' ? 'yearly' : 'monthly',
                                                });
                                              }}
                                              className="w-full flex items-center justify-between px-2 py-1.5 rounded-sm hover:bg-accent text-left cursor-pointer"
                                            >
                                              <span>Unit</span>
                                              <span className="font-mono text-[11px] text-muted-foreground">
                                                /{effCadence === 'yearly' ? 'yr' : 'mo'}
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
                                            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-sm hover:bg-accent text-left cursor-pointer"
                                          >
                                            {opt.muted ? (
                                              <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                                            ) : (
                                              <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                                            )}
                                            <span>{opt.muted ? 'Include' : 'Mute'}</span>
                                          </button>

                                          {tree.rows.length > 1 && (
                                            <>
                                              <button
                                                type="button"
                                                disabled={rIdx === 0}
                                                onClick={() =>
                                                  handleMoveLayer(tree.id, row.id, -1)
                                                }
                                                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-sm hover:bg-accent text-left disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                                              >
                                                <ArrowUp className="h-3.5 w-3.5 text-muted-foreground" />
                                                <span>Move step up</span>
                                              </button>
                                              <button
                                                type="button"
                                                disabled={rIdx === tree.rows.length - 1}
                                                onClick={() =>
                                                  handleMoveLayer(tree.id, row.id, 1)
                                                }
                                                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-sm hover:bg-accent text-left disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                                              >
                                                <ArrowDown className="h-3.5 w-3.5 text-muted-foreground" />
                                                <span>Move step down</span>
                                              </button>
                                            </>
                                          )}

                                          <div className="my-1 border-t border-border" />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleDeleteOptionOrLayer(tree.id, row.id, opt.id)
                                            }
                                            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-sm hover:bg-destructive/10 text-destructive text-left cursor-pointer"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                            <span>
                                              {row.options.length > 1
                                                ? 'Remove option'
                                                : 'Remove step'}
                                            </span>
                                          </button>
                                        </PopoverContent>
                                      </Popover>

                                      {/* Line 1: Quiet Label */}
                                      <input
                                        ref={(el) => focusIfTargeted(el, `opt-name-${opt.id}`)}
                                        type="text"
                                        value={opt.name}
                                        onChange={(e) =>
                                          handleUpdateOption(tree.id, row.id, opt.id, {
                                            name: e.target.value,
                                          })
                                        }
                                        placeholder={
                                          rIdx === 0
                                            ? 'Starting inflow'
                                            : row.options.length > 1
                                              ? 'Option'
                                              : 'Label'
                                        }
                                        aria-label="Block label"
                                        className="w-full pr-5 bg-transparent text-xs text-muted-foreground placeholder:text-muted-foreground/45 focus:outline-none truncate"
                                      />

                                      {/* Line 2: Operation + Value */}
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={opt.expr}
                                        onChange={(e) =>
                                          handleUpdateOption(tree.id, row.id, opt.id, {
                                            expr: e.target.value,
                                          })
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' && rIdx === tree.rows.length - 1) {
                                            e.preventDefault();
                                            handleAddNextLayer(tree.id);
                                          }
                                        }}
                                        placeholder={rIdx === 0 ? '+8000' : '-350 or -22%'}
                                        aria-label="Block value and operation"
                                        className={cn(
                                          'w-full mt-0.5 bg-transparent font-mono tabular-nums text-base font-medium placeholder:text-muted-foreground/35 focus:outline-none',
                                          valueTone,
                                        )}
                                      />

                                      {/* Whisper-quiet computed hint only when useful */}
                                      {subHint && (
                                        <div className="mt-0.5 text-[11px] font-mono tabular-nums text-muted-foreground/75 truncate">
                                          {subHint}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Quiet ghost + on the right edge to add a parallel alternative */}
                              <button
                                type="button"
                                onClick={() => handleAddAlternative(tree.id, row.id)}
                                title="Add alternative to this step"
                                aria-label="Add alternative to this step"
                                className="absolute left-full ml-2.5 h-6 w-6 rounded-full border border-dashed border-border text-muted-foreground/55 opacity-55 hover:opacity-100 hover:border-foreground/40 hover:text-foreground hover:bg-card inline-flex items-center justify-center transition-all cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {/* Bottom Stem + Quiet Add Next Step Button */}
                      <div className="flex flex-col items-center">
                        <div className="h-6 w-px bg-border" />
                        <button
                          type="button"
                          onClick={() => handleAddNextLayer(tree.id)}
                          title="Add next step below"
                          aria-label="Add next step below"
                          className="h-7 px-2.5 rounded-full border border-dashed border-border bg-background/80 text-xs text-muted-foreground hover:text-foreground hover:border-foreground/40 hover:bg-card inline-flex items-center gap-1 transition-all cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Step</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Ultra-quiet syntax hint only when board is blank */}
              {isBlankState && (
                <p className="relative z-10 mt-6 text-xs text-muted-foreground/70 text-center max-w-sm leading-relaxed">
                  Type <span className="font-mono text-foreground/80">+8000</span> for inflow,{' '}
                  <span className="font-mono text-foreground/80">-22%</span> for tax, or{' '}
                  <span className="font-mono text-foreground/80">-4800/12</span> for expenses.
                  Use <span className="font-mono">New flow</span> to compare a completely separate tree on the same range.
                </p>
              )}
            </div>
          </div>

          {/* RIGHT: Shared Final Range Axis + Unified Operations Comparison List */}
          <aside
            className="min-h-0 flex flex-col bg-card/30 overflow-hidden"
            aria-label="Final outcomes comparison"
          >
            {/* Range Header & Visual Scale */}
            <div className="px-5 pt-4 pb-3.5 border-b border-border/80 space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Left with
                  </span>
                  {cadenceEnabled && (
                    <span className="text-[11px] font-mono text-muted-foreground">
                      /{targetPeriod === 'monthly' ? 'mo' : 'yr'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {computed.outcomes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSortByAmount(prev => !prev)}
                      title="Switch between flow order and grouping by final amount"
                      className={cn(
                        'inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded transition-colors cursor-pointer',
                        sortByAmount
                          ? 'bg-secondary text-foreground font-medium'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <ArrowUpDown className="h-3 w-3" />
                      <span>{sortByAmount ? 'By amount' : 'Flow order'}</span>
                    </button>
                  )}
                  {effectivePinnedKey && (
                    <button
                      type="button"
                      onClick={() => setPinnedComboKey(null)}
                      className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <PinOff className="h-3 w-3" />
                      <span>Unpin</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Single-path clean readout vs Multi-option Shared Range Axis */}
              {computed.outcomes.length <= 1 ? (
                <div className="space-y-1">
                  <div
                    className={cn(
                      'text-2xl font-semibold font-mono tabular-nums tracking-tight',
                      (computed.outcomes[0]?.running ?? 0) < 0
                        ? 'text-destructive'
                        : 'text-foreground',
                    )}
                  >
                    {formatCurrency(computed.outcomes[0]?.running ?? 0, baseCurrency)}
                  </div>
                  {(computed.outcomes[0]?.grossInflow ?? 0) > 0 && (
                    <p className="text-xs font-mono tabular-nums text-muted-foreground">
                      {computed.outcomes[0].keptPct.toFixed(0)}% of{' '}
                      {formatCompactCurrency(computed.outcomes[0].grossInflow, baseCurrency)} kept
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {/* Overall Range Readout across ALL trees */}
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-base font-semibold font-mono tabular-nums tracking-tight text-foreground">
                      {Math.abs(computed.finalMax - computed.finalMin) < 0.01
                        ? formatCompactCurrency(computed.finalMax, baseCurrency)
                        : `${formatCompactCurrency(computed.finalMin, baseCurrency)} – ${formatCompactCurrency(computed.finalMax, baseCurrency)}`}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {computed.totalCombinations} options
                    </span>
                  </div>

                  {/* Shared Horizontal Range Axis */}
                  <div className="pt-2 pb-1 px-1.5">
                    <div
                      className="relative w-full"
                      style={{ height: `${22 + maxDotLane * 11}px` }}
                    >
                      <div className="absolute left-0 right-0 bottom-2.5 h-px bg-border" />
                      <div className="absolute left-0 bottom-1.5 h-2 w-px bg-border" />
                      <div className="absolute right-0 bottom-1.5 h-2 w-px bg-border" />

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
                            ? 'var(--destructive)'
                            : getTreeAccent(outcome.treeIndex, multiTree);

                        const diverging = outcome.picks
                          .filter(p => p.isMulti)
                          .map(p => p.optName)
                          .join(' · ');
                        const tooltipLabel = multiTree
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
                              backgroundColor: isLit ? accent : 'var(--background)',
                            }}
                            className={cn(
                              'absolute -translate-x-1/2 h-2.5 w-2.5 rounded-full border-[1.5px] transition-all cursor-pointer focus:outline-none',
                              isLit ? 'scale-125 z-20' : 'z-10 hover:scale-110',
                              isPinned && 'ring-2 ring-foreground/25',
                              isDimmed && 'opacity-20',
                            )}
                          />
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-muted-foreground/80">
                      <span>{formatCompactCurrency(computed.finalMin, baseCurrency)}</span>
                      <span>{formatCompactCurrency(computed.finalMax, baseCurrency)}</span>
                    </div>
                  </div>

                  {/* Quiet Tree Legend (only when >= 2 trees exist; hover to isolate tree) */}
                  {multiTree && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                      {trees.map((tree, tIdx) => {
                        const accent = getTreeAccent(tIdx, true);
                        const name =
                          tree.name.trim() || `Flow ${String.fromCharCode(65 + (tIdx % 26))}`;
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
                              'inline-flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground transition-opacity cursor-pointer',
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

            {/* Quiet Flat Hairline Comparison & Operations List */}
            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-2">
              {computed.truncated && (
                <p className="py-2 text-xs text-muted-foreground border-b border-border/60">
                  Showing first {computed.outcomes.length} of {computed.totalCombinations} options. Mute alternatives via ⋯ to narrow down.
                </p>
              )}

              {computed.outcomes.length <= 1 ? (
                <div className="py-3 space-y-3">
                  {/* Still list operations cleanly even for a single path */}
                  {(computed.outcomes[0]?.operations.length ?? 0) > 0 && (
                    <div className="divide-y divide-border/50">
                      {computed.outcomes[0].operations.map((op) => (
                        <div
                          key={`${op.rowId}-${op.optId}`}
                          onMouseEnter={() => setHoveredOptId(op.optId)}
                          onMouseLeave={() => {
                            if (hoveredOptId === op.optId) setHoveredOptId(null);
                          }}
                          className={cn(
                            'flex items-baseline justify-between gap-3 py-2 px-2 -mx-2 rounded-md transition-colors',
                            hoveredOptId === op.optId && 'bg-muted/60',
                          )}
                        >
                          <span className="text-xs text-muted-foreground truncate">
                            {op.name}
                          </span>
                          <div className="flex items-baseline gap-2 shrink-0 font-mono tabular-nums">
                            {op.kind === 'percent' && (
                              <span className="text-[11px] text-muted-foreground">
                                {op.expr}
                              </span>
                            )}
                            <span
                              className={cn(
                                'text-xs font-medium',
                                op.delta > 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-foreground',
                              )}
                            >
                              {formatSignedCompact(op.delta, baseCurrency)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Click <span className="font-mono text-foreground">+</span> next to a step for alternatives, or{' '}
                    <span className="font-mono text-foreground">New flow</span> to add another independent tree.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-border/50">
                  {displayedOutcomes.map((outcome) => {
                    const divergingPicks = outcome.picks.filter(p => p.isMulti);
                    const divergingLabel = divergingPicks.map(p => p.optName).join(' · ');
                    const pathTitle = multiTree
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
                      ? 'var(--destructive)'
                      : getTreeAccent(outcome.treeIndex, multiTree);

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
                          'w-full text-left py-2.5 px-2 -mx-2 rounded-md transition-all cursor-pointer space-y-1 focus:outline-none',
                          isLit && 'bg-muted/60',
                          isDimmed && 'opacity-35',
                        )}
                      >
                        {/* Primary line: tree + path + final amount */}
                        <div className="flex items-baseline justify-between gap-3">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isPinned ? (
                              <Pin className="h-3 w-3 shrink-0 text-foreground" />
                            ) : multiTree ? (
                              <span
                                className="h-1.5 w-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: accent }}
                              />
                            ) : null}
                            <span className="text-xs font-medium text-foreground truncate">
                              {pathTitle}
                            </span>
                          </div>

                          <div className="flex items-baseline gap-2 shrink-0 font-mono tabular-nums">
                            {showDelta && (
                              <span className="text-[11px] text-muted-foreground">
                                {formatSignedCompact(deltaVsPinned, baseCurrency)}
                              </span>
                            )}
                            <span
                              className={cn(
                                'text-sm font-medium',
                                isNeg ? 'text-destructive' : 'text-foreground',
                              )}
                            >
                              {formatCompactCurrency(outcome.running, baseCurrency)}
                            </span>
                            {outcome.grossInflow > 0 && (
                              <span className="text-[11px] text-muted-foreground w-8 text-right">
                                {outcome.keptPct.toFixed(0)}%
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Secondary quiet operations chain */}
                        {opsLine && (
                          <div className="text-[11px] font-mono tabular-nums text-muted-foreground/75 truncate">
                            {opsLine}
                          </div>
                        )}

                        {/* Razor-thin shared range track showing relative position */}
                        <div className="relative h-[2px] w-full rounded-full bg-border/70 overflow-hidden pt-0.5">
                          <div
                            className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-150"
                            style={{
                              width: `${Math.max(4, outcome.rangePositionPct)}%`,
                              backgroundColor: accent,
                              opacity: isLit ? 1 : 0.48,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {computed.outcomes.length > INITIAL_VISIBLE_OUTCOMES && (
                <div className="pt-3 pb-2 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllOutcomes(prev => !prev)}
                    className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 cursor-pointer"
                  >
                    {showAllOutcomes
                      ? `Show first ${INITIAL_VISIBLE_OUTCOMES}`
                      : `Show all ${computed.outcomes.length} options`}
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
