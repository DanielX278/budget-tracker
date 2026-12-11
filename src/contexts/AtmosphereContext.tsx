/* eslint-disable react-refresh/only-export-components */
import * as React from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '@/contexts/DataContext';
import { useProjection } from '@/hooks/useProjection';
import { FLUX_PALETTE_IDS, type FluxPaletteId } from '@/lib/oklab';

export type AtmospherePreference = 'auto' | FluxPaletteId;
export type AtmosphereTone = 'ocean' | 'surplus' | 'triage' | 'alert' | 'wishlist' | 'vault';

export interface FluxEventSignal {
  seq: number;
  kind: 'impulse' | 'bloom';
  strength: number;
  paletteOverride?: FluxPaletteId;
  wobble?: boolean;
}

export interface AtmosphereContextValue {
  preference: AtmospherePreference;
  setPreference: (pref: AtmospherePreference) => void;
  activePalette: FluxPaletteId;
  autoTone: AtmosphereTone;
  lastSignal: FluxEventSignal | null;
  triggerImpulse: (strength?: number) => void;
  triggerBloom: (opts?: { strength?: number; paletteOverride?: FluxPaletteId; wobble?: boolean }) => void;
}

const STORAGE_KEY = 'budgetTracker_atmospherePref';

/**
 * Material-You dynamic surface tokens tuned for WCAG AA (>= 4.5:1) contrast on
 * porcelain (#FCFCFA) and pastel containers per DESIGN.md.
 */
interface AtmosphereSurfaceTokens {
  container: string;
  containerStrong: string;
  accent: string;
  ink: string;
}

const PALETTE_SURFACE_TOKENS: Record<FluxPaletteId, AtmosphereSurfaceTokens> = {
  ocean: {
    container: '#E8F4FD',
    containerStrong: '#D3E9FB',
    accent: '#0369A1',
    ink: '#0C4A6E',
  },
  forest: {
    container: '#E7F8F0',
    containerStrong: '#CFF0E1',
    accent: '#047857',
    ink: '#064E3B',
  },
  sunset: {
    container: '#FEF5E4',
    containerStrong: '#FCE7C3',
    accent: '#B45309',
    ink: '#78350F',
  },
  ember: {
    container: '#FFEBEF',
    containerStrong: '#FAD4DD',
    accent: '#BE123C',
    ink: '#881337',
  },
  portfolio: {
    container: '#F3EEFF',
    containerStrong: '#E6DCFE',
    accent: '#6D28D9',
    ink: '#4C1D95',
  },
};

const TONE_TO_PALETTE: Record<AtmosphereTone, FluxPaletteId> = {
  alert: 'ember',
  triage: 'sunset',
  surplus: 'forest',
  ocean: 'ocean',
  wishlist: 'portfolio',
  vault: 'forest',
};

function isValidPreference(value: string | null): value is AtmospherePreference {
  if (value === 'auto') return true;
  if (!value) return false;
  return (FLUX_PALETTE_IDS as readonly string[]).includes(value);
}

function readStoredPreference(): AtmospherePreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (isValidPreference(raw)) return raw;
  } catch {
    // Ignore storage access errors in private/restricted contexts
  }
  return 'auto';
}

function writeStoredPreference(pref: AtmospherePreference): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // Ignore storage quota/access errors
  }
}

const DEFAULT_CONTEXT_VALUE: AtmosphereContextValue = {
  preference: 'auto',
  setPreference: () => {},
  activePalette: 'ocean',
  autoTone: 'ocean',
  lastSignal: null,
  triggerImpulse: () => {},
  triggerBloom: () => {},
};

const AtmosphereContext = createContext<AtmosphereContextValue>(DEFAULT_CONTEXT_VALUE);

function AtmosphereProviderInner({
  autoTone,
  children,
}: {
  autoTone: AtmosphereTone;
  children: React.ReactNode;
}): React.ReactElement {
  const [preference, setPreferenceState] = useState<AtmospherePreference>(readStoredPreference);
  const [lastSignal, setLastSignal] = useState<FluxEventSignal | null>(null);
  const signalSeqRef = useRef(0);

  const setPreference = useCallback((pref: AtmospherePreference) => {
    const normalized: AtmospherePreference = isValidPreference(pref) ? pref : 'auto';
    setPreferenceState(normalized);
    writeStoredPreference(normalized);
  }, []);

  const activePalette: FluxPaletteId =
    preference === 'auto' ? TONE_TO_PALETTE[autoTone] : preference;

  const triggerImpulse = useCallback((strength = 0.8) => {
    signalSeqRef.current += 1;
    setLastSignal({
      seq: signalSeqRef.current,
      kind: 'impulse',
      strength,
    });
  }, []);

  const triggerBloom = useCallback(
    (opts?: { strength?: number; paletteOverride?: FluxPaletteId; wobble?: boolean }) => {
      signalSeqRef.current += 1;
      setLastSignal({
        seq: signalSeqRef.current,
        kind: 'bloom',
        strength: opts?.strength ?? 0.9,
        paletteOverride: opts?.paletteOverride,
        wobble: opts?.wobble,
      });
    },
    [],
  );

  // Sync Material-You dynamic custom properties onto :root
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const tokens = PALETTE_SURFACE_TOKENS[activePalette] ?? PALETTE_SURFACE_TOKENS.ocean;
    root.style.setProperty('--atm-container', tokens.container);
    root.style.setProperty('--atm-container-strong', tokens.containerStrong);
    root.style.setProperty('--atm-accent', tokens.accent);
    root.style.setProperty('--atm-ink', tokens.ink);
    root.dataset.atmosphere = activePalette;
  }, [activePalette]);

  const value = useMemo<AtmosphereContextValue>(
    () => ({
      preference,
      setPreference,
      activePalette,
      autoTone,
      lastSignal,
      triggerImpulse,
      triggerBloom,
    }),
    [preference, setPreference, activePalette, autoTone, lastSignal, triggerImpulse, triggerBloom],
  );

  return <AtmosphereContext.Provider value={value}>{children}</AtmosphereContext.Provider>;
}

/**
 * Connected branch that reads live financial reality from DataProvider + useProjection.
 * Rendered inside DataContextGuard so AtmosphereProvider remains resilient even if mounted
 * outside DataProvider in isolated previews or tests.
 */
function AtmosphereProviderWithData({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const { transactions } = useData();
  const { currentCash, projectedCash } = useProjection();

  const autoTone: AtmosphereTone = useMemo(() => {
    if (projectedCash < 0) return 'alert';
    const hasNeedsReview = transactions.some((tx) => tx.needsReview);
    if (hasNeedsReview) return 'triage';
    if (projectedCash > currentCash && currentCash > 0) return 'surplus';
    return 'ocean';
  }, [projectedCash, currentCash, transactions]);

  return <AtmosphereProviderInner autoTone={autoTone}>{children}</AtmosphereProviderInner>;
}

interface DataContextGuardProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface DataContextGuardState {
  missingDataContext: boolean;
  unexpectedError: unknown;
}

class DataContextGuard extends React.Component<DataContextGuardProps, DataContextGuardState> {
  state: DataContextGuardState = { missingDataContext: false, unexpectedError: null };

  static getDerivedStateFromError(error: unknown): DataContextGuardState {
    if (error instanceof Error && error.message.includes('DataProvider')) {
      return { missingDataContext: true, unexpectedError: null };
    }
    return { missingDataContext: false, unexpectedError: error };
  }

  componentDidCatch(): void {
    // Handled via state in getDerivedStateFromError
  }

  render(): React.ReactNode {
    if (this.state.unexpectedError) {
      throw this.state.unexpectedError;
    }
    if (this.state.missingDataContext) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export function AtmosphereProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <DataContextGuard
      fallback={<AtmosphereProviderInner autoTone="ocean">{children}</AtmosphereProviderInner>}
    >
      <AtmosphereProviderWithData>{children}</AtmosphereProviderWithData>
    </DataContextGuard>
  );
}

export function useAtmosphere(): AtmosphereContextValue {
  return useContext(AtmosphereContext);
}
