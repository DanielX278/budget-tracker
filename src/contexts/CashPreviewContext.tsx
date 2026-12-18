/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export interface CashPreviewDelta {
  /** Change to Current Cash (Now) in baseCurrency */
  currentDelta: number;
  /** Change to Projected Cash (Future) in baseCurrency */
  projectedDelta: number;
  /** Change to the active project's own Paid total (card-local sign, horizon-independent) */
  projectPaidDelta?: number;
  /** Change to the active project's own Planned total (card-local sign, horizon-independent) */
  projectPlannedDelta?: number;
  /**
   * 'outside': modification has future value, but none falls inside the selected projection horizon.
   * 'partial': part of the modification falls inside the horizon and part falls after it.
   */
  horizonStatus?: 'outside' | 'partial';
  /** Optional short label for screen readers / debugging */
  source?: string;
}

export interface CashPulseDelta extends CashPreviewDelta {
  id: number;
}

interface CashPreviewStateValue {
  preview: CashPreviewDelta | null;
  pulse: CashPulseDelta | null;
}

interface CashPreviewActionsValue {
  setPreview: (next: CashPreviewDelta | null) => void;
  clearPreview: () => void;
  triggerPulse: (delta: CashPreviewDelta) => void;
}

const CashPreviewStateContext = createContext<CashPreviewStateValue>({
  preview: null,
  pulse: null,
});

const CashPreviewActionsContext = createContext<CashPreviewActionsValue>({
  setPreview: () => {},
  clearPreview: () => {},
  triggerPulse: () => {},
});

const PULSE_DURATION_MS = 1350;

export function CashPreviewProvider({ children }: { children: ReactNode }) {
  const [preview, setPreviewState] = useState<CashPreviewDelta | null>(null);
  const [pulse, setPulse] = useState<CashPulseDelta | null>(null);
  const pulseIdRef = useRef(0);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    };
  }, []);

  const setPreview = useCallback((next: CashPreviewDelta | null) => {
    if (
      !next ||
      (Math.abs(next.currentDelta) < 0.005 &&
        Math.abs(next.projectedDelta) < 0.005 &&
        Math.abs(next.projectPaidDelta ?? 0) < 0.005 &&
        Math.abs(next.projectPlannedDelta ?? 0) < 0.005 &&
        next.horizonStatus !== 'outside')
    ) {
      setPreviewState(null);
      return;
    }
    setPreviewState(next);
  }, []);

  const clearPreview = useCallback(() => {
    setPreviewState(null);
  }, []);

  const triggerPulse = useCallback((delta: CashPreviewDelta) => {
    if (
      Math.abs(delta.currentDelta) < 0.005 &&
      Math.abs(delta.projectedDelta) < 0.005 &&
      Math.abs(delta.projectPaidDelta ?? 0) < 0.005 &&
      Math.abs(delta.projectPlannedDelta ?? 0) < 0.005
    ) {
      return;
    }
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    pulseIdRef.current += 1;
    setPulse({ ...delta, id: pulseIdRef.current });
    setPreviewState(null);
    pulseTimerRef.current = setTimeout(() => {
      setPulse(null);
      pulseTimerRef.current = null;
    }, PULSE_DURATION_MS);
  }, []);

  const stateValue = useMemo<CashPreviewStateValue>(
    () => ({ preview, pulse }),
    [preview, pulse],
  );

  const actionsValue = useMemo<CashPreviewActionsValue>(
    () => ({ setPreview, clearPreview, triggerPulse }),
    [setPreview, clearPreview, triggerPulse],
  );

  return (
    <CashPreviewActionsContext.Provider value={actionsValue}>
      <CashPreviewStateContext.Provider value={stateValue}>
        {children}
      </CashPreviewStateContext.Provider>
    </CashPreviewActionsContext.Provider>
  );
}

/** Read-only state hook — only subscribe from small display components (CashSummary, summary cards). */
export function useCashPreviewState(): CashPreviewStateValue {
  return useContext(CashPreviewStateContext);
}

/** Stable actions hook — never triggers re-renders when preview/pulse state changes. */
export function useCashPreviewActions(): CashPreviewActionsValue {
  return useContext(CashPreviewActionsContext);
}

export function useCashPreview(): CashPreviewStateValue & CashPreviewActionsValue {
  const state = useContext(CashPreviewStateContext);
  const actions = useContext(CashPreviewActionsContext);
  return useMemo(() => ({ ...state, ...actions }), [state, actions]);
}
