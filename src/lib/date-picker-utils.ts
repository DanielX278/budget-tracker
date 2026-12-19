/** Local-time ISO (YYYY-MM-DD) helpers shared by the date picker system. */

export const WEEKDAY_SHORT = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ── ISO helpers (local-time, YYYY-MM-DD) ─────────────────────────────────── */

export function parseIsoParts(iso?: string | null): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDaysIso(baseIso: string, days: number): string {
  const p = parseIsoParts(baseIso);
  if (!p) return baseIso;
  const d = new Date(p.year, p.month - 1, p.day + days);
  return toIsoDate(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addMonthsIso(baseIso: string, months: number): string {
  const p = parseIsoParts(baseIso);
  if (!p) return baseIso;
  const target = new Date(p.year, p.month - 1 + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return toIsoDate(target.getFullYear(), target.getMonth(), Math.min(p.day, lastDay));
}

/** "Monday 30 November" (year appended when not the current year). */
export function formatNaturalDate(iso?: string | null): string {
  const p = parseIsoParts(iso);
  if (!p) return '';
  const local = new Date(p.year, p.month - 1, p.day);
  const base = `${WEEKDAY_NAMES[local.getDay()]} ${p.day} ${MONTH_NAMES[p.month - 1]}`;
  return p.year !== new Date().getFullYear() ? `${base} ${p.year}` : base;
}

/** "Mon 30 Nov" (year appended when not the current year). Fits narrow form fields. */
export function formatShortNaturalDate(iso?: string | null): string {
  const p = parseIsoParts(iso);
  if (!p) return '';
  const local = new Date(p.year, p.month - 1, p.day);
  const base = `${WEEKDAY_ABBR[local.getDay()]} ${p.day} ${MONTH_ABBR[p.month - 1]}`;
  return p.year !== new Date().getFullYear() ? `${base} ${p.year}` : base;
}

