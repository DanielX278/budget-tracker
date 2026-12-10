export type SettingsTabId = 'general' | 'sync' | 'ai' | 'keywords' | 'data';

export type SettingsTabInput =
  | SettingsTabId
  | 'integrations'
  | 'categorization';

export function normalizeSettingsTab(tab?: SettingsTabInput): SettingsTabId {
  switch (tab) {
    case 'sync':
    case 'integrations':
      return 'sync';
    case 'ai':
      return 'ai';
    case 'keywords':
    case 'categorization':
      return 'keywords';
    case 'data':
      return 'data';
    case 'general':
    default:
      return 'general';
  }
}

export interface SettingsTabMeta {
  id: SettingsTabId;
  label: string;
  pillActive: string;
  accentText: string;
  softBand: string;
}

export const SETTINGS_TABS: SettingsTabMeta[] = [
  {
    id: 'general',
    label: 'General',
    pillActive: 'bg-emerald-700 text-white',
    accentText: 'text-emerald-800',
    softBand: 'bg-emerald-50/85',
  },
  {
    id: 'sync',
    label: 'Sync',
    pillActive: 'bg-sky-700 text-white',
    accentText: 'text-sky-800',
    softBand: 'bg-sky-50/85',
  },
  {
    id: 'ai',
    label: 'AI & Testing',
    pillActive: 'bg-violet-700 text-white',
    accentText: 'text-violet-800',
    softBand: 'bg-violet-50/85',
  },
  {
    id: 'keywords',
    label: 'Keywords',
    pillActive: 'bg-amber-700 text-white',
    accentText: 'text-amber-800',
    softBand: 'bg-amber-50/85',
  },
  {
    id: 'data',
    label: 'Data & Backups',
    pillActive: 'bg-teal-700 text-white',
    accentText: 'text-teal-800',
    softBand: 'bg-teal-50/85',
  },
];

export interface PersistedSettingsForm {
  todoistToken: string;
  todoistProjectId: string;
  todoistInboxId: string;
  aiToken: string;
  aiModel: string;
}
