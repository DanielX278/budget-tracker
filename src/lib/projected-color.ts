import { useCallback, useEffect, useState } from 'react';

export type ProjectedColorMode = 'three-tone' | 'zero-threshold' | 'vs-current';
export type ProjectedTone = 'emerald' | 'amber' | 'rose';

const STORAGE_KEY = 'budgetTracker_projectedColorMode';
const CHANGE_EVENT = 'budgetTracker:projectedColorModeChange';

export const DEFAULT_PROJECTED_COLOR_MODE: ProjectedColorMode = 'three-tone';

export function readProjectedColorMode(): ProjectedColorMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'three-tone' || raw === 'zero-threshold' || raw === 'vs-current') {
      return raw;
    }
  } catch {
    // Ignore storage errors (private browsing, etc.)
  }
  return DEFAULT_PROJECTED_COLOR_MODE;
}

export function writeProjectedColorMode(mode: ProjectedColorMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<ProjectedColorMode>(CHANGE_EVENT, { detail: mode }));
}

export function useProjectedColorMode(): [
  ProjectedColorMode,
  (mode: ProjectedColorMode) => void,
] {
  const [mode, setModeState] = useState<ProjectedColorMode>(() => readProjectedColorMode());

  useEffect(() => {
    const onCustomChange = (e: Event) => {
      const next = (e as CustomEvent<ProjectedColorMode>).detail;
      if (next === 'three-tone' || next === 'zero-threshold' || next === 'vs-current') {
        setModeState(next);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setModeState(readProjectedColorMode());
      }
    };
    window.addEventListener(CHANGE_EVENT, onCustomChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onCustomChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setMode = useCallback((next: ProjectedColorMode) => {
    setModeState(next);
    writeProjectedColorMode(next);
  }, []);

  return [mode, setMode];
}

export function getProjectedTone(
  currentCash: number,
  projectedCash: number,
  mode: ProjectedColorMode = DEFAULT_PROJECTED_COLOR_MODE,
): ProjectedTone {
  if (mode === 'zero-threshold') {
    return projectedCash >= 0 ? 'emerald' : 'rose';
  }
  if (mode === 'vs-current') {
    return projectedCash >= currentCash ? 'emerald' : 'rose';
  }
  // 'three-tone': red if < 0, orange/amber if 0 <= projected < current, green if projected >= current
  if (projectedCash < 0) return 'rose';
  if (projectedCash < currentCash) return 'amber';
  return 'emerald';
}

export interface ProjectedToneStyle {
  /** Solid pastel hex for DashboardForecastPipeline card & concave bridges */
  pipelineSurface: string;
  /** Tailwind pastel card background for Onboarding & CashSummary popover */
  softBgClass: string;
  /** Heading & active horizon pill text (>= 4.5:1) */
  headingTextClass: string;
  /** Primary metric figure text (>= 4.5:1) */
  amountTextClass: string;
  /** Secondary breakdown summary figure text (>= 4.5:1) */
  summaryTextClass: string;
  /** Dismiss/close icon button inside active horizon pill */
  pillCloseClass: string;
  /** Status dot color */
  dotClass: string;
}

export const PROJECTED_TONE_STYLES: Record<ProjectedTone, ProjectedToneStyle> = {
  emerald: {
    pipelineSurface: '#D5F5E6',
    softBgClass: 'bg-[#D5F5E6]',
    headingTextClass: 'text-emerald-900',
    amountTextClass: 'text-emerald-800',
    summaryTextClass: 'text-emerald-700',
    pillCloseClass: 'text-emerald-900/75 hover:text-emerald-900 hover:bg-emerald-900/10',
    dotClass: 'bg-emerald-700',
  },
  amber: {
    pipelineSurface: '#FDE4B8',
    softBgClass: 'bg-[#FDE4B8]',
    headingTextClass: 'text-amber-900',
    amountTextClass: 'text-amber-800',
    summaryTextClass: 'text-amber-800',
    pillCloseClass: 'text-amber-900/75 hover:text-amber-900 hover:bg-amber-900/10',
    dotClass: 'bg-amber-700',
  },
  rose: {
    pipelineSurface: '#FDE2E5',
    softBgClass: 'bg-[#FDE2E5]',
    headingTextClass: 'text-rose-900',
    amountTextClass: 'text-rose-800',
    summaryTextClass: 'text-rose-700',
    pillCloseClass: 'text-rose-900/75 hover:text-rose-900 hover:bg-rose-900/10',
    dotClass: 'bg-rose-700',
  },
};
