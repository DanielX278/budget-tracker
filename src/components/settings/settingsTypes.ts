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
    pillActive: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    softBand: 'bg-emerald-500/[0.08] dark:bg-emerald-400/[0.09]',
  },
  {
    id: 'sync',
    label: 'Sync',
    pillActive: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-sky-950',
    accentText: 'text-sky-700 dark:text-sky-300',
    softBand: 'bg-sky-500/[0.08] dark:bg-sky-400/[0.09]',
  },
  {
    id: 'ai',
    label: 'AI & Testing',
    pillActive: 'bg-violet-600 text-white dark:bg-violet-500 dark:text-violet-950',
    accentText: 'text-violet-700 dark:text-violet-300',
    softBand: 'bg-violet-500/[0.08] dark:bg-violet-400/[0.09]',
  },
  {
    id: 'keywords',
    label: 'Keywords',
    pillActive: 'bg-amber-600 text-white dark:bg-amber-500 dark:text-amber-950',
    accentText: 'text-amber-700 dark:text-amber-300',
    softBand: 'bg-amber-500/[0.09] dark:bg-amber-400/[0.09]',
  },
  {
    id: 'data',
    label: 'Data & Backups',
    pillActive: 'bg-teal-600 text-white dark:bg-teal-500 dark:text-teal-950',
    accentText: 'text-teal-700 dark:text-teal-300',
    softBand: 'bg-teal-500/[0.08] dark:bg-teal-400/[0.09]',
  },
];

export interface PersistedSettingsForm {
  todoistToken: string;
  todoistProjectId: string;
  todoistInboxId: string;
  aiToken: string;
  aiModel: string;
}
