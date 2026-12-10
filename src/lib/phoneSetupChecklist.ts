import { useCallback, useEffect, useState } from 'react';

/**
 * Persistent user checklist for phone-to-desktop expense logging setup.
 *
 * Distinguishes between:
 *  - Complementary options (can be combined; duplicates are skipped automatically)
 *  - Alternative options (choose one primary hands-free delivery channel: Synced Folder OR Todoist Bridge)
 */
export type PhoneSetupItemId =
  | 'qr-paired'
  | 'channel-folder'
  | 'channel-todoist'
  | 'ios-apple-pay'
  | 'ios-screen-capture'
  | 'ios-share-sheet'
  | 'ios-siri'
  | 'android-payments'
  | 'auto-email';

export type PhoneSetupChecklistState = Partial<Record<PhoneSetupItemId, boolean>>;

const STORAGE_KEY = 'budgetTracker_phoneSetupChecklist';
const OS_STORAGE_KEY = 'budgetTracker_phoneSetupOs';
const CHANGE_EVENT = 'budgetTracker:phoneSetupChecklistChanged';

export type PhoneOs = 'ios' | 'android';
export type DesktopOs = 'mac' | 'win';

export interface SetupOsSelection {
  phone: PhoneOs;
  desktop: DesktopOs;
}

function detectDefaultOs(): SetupOsSelection {
  if (typeof navigator === 'undefined') {
    return { phone: 'ios', desktop: 'mac' };
  }
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const isWin = /Win/i.test(platform) || /Windows/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  return {
    phone: isAndroid ? 'android' : 'ios',
    desktop: isWin ? 'win' : 'mac',
  };
}

export function readSetupOsSelection(): SetupOsSelection {
  if (typeof localStorage === 'undefined') return detectDefaultOs();
  try {
    const raw = localStorage.getItem(OS_STORAGE_KEY);
    if (!raw) return detectDefaultOs();
    const parsed = JSON.parse(raw) as Partial<SetupOsSelection>;
    if (
      (parsed.phone === 'ios' || parsed.phone === 'android') &&
      (parsed.desktop === 'mac' || parsed.desktop === 'win')
    ) {
      return { phone: parsed.phone, desktop: parsed.desktop };
    }
  } catch {
    // ignore malformed storage
  }
  return detectDefaultOs();
}

export function writeSetupOsSelection(next: SetupOsSelection): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(OS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

export function readPhoneSetupChecklist(): PhoneSetupChecklistState {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as PhoneSetupChecklistState;
    }
  } catch {
    // ignore malformed storage
  }
  return {};
}

export function writePhoneSetupChecklist(next: PhoneSetupChecklistState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
    }
  } catch {
    // ignore quota errors
  }
}

export function usePhoneSetupChecklist() {
  const [checked, setChecked] = useState<PhoneSetupChecklistState>(() => readPhoneSetupChecklist());

  useEffect(() => {
    const sync = () => setChecked(readPhoneSetupChecklist());
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const toggle = useCallback((id: PhoneSetupItemId, value?: boolean) => {
    const current = readPhoneSetupChecklist();
    const nextVal = typeof value === 'boolean' ? value : !current[id];
    const next: PhoneSetupChecklistState = { ...current, [id]: nextVal };
    writePhoneSetupChecklist(next);
    setChecked(next);
  }, []);

  const isChecked = useCallback(
    (id: PhoneSetupItemId, autoDetected = false): boolean => {
      if (typeof checked[id] === 'boolean') {
        return checked[id]!;
      }
      return autoDetected;
    },
    [checked],
  );

  return { checked, toggle, isChecked };
}
