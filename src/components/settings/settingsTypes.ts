export type SettingsTabId =
  | 'personalize'
  | 'phone'
  | 'categorization'
  | 'data'
  | 'advanced';

export type SettingsTabInput =
  | SettingsTabId
  | 'general'
  | 'sync'
  | 'integrations'
  | 'ai'
  | 'keywords';

export function normalizeSettingsTab(tab?: SettingsTabInput): SettingsTabId {
  switch (tab) {
    case 'phone':
    case 'sync':
    case 'integrations':
      return 'phone';
    case 'categorization':
    case 'keywords':
      return 'categorization';
    case 'data':
      return 'data';
    case 'advanced':
    case 'ai':
      return 'advanced';
    case 'personalize':
    case 'general':
    default:
      return 'personalize';
  }
}

export interface SettingsTabMeta {
  id: SettingsTabId;
  label: string;
  pillActive: string;
}

export const SETTINGS_TABS: SettingsTabMeta[] = [
  {
    id: 'personalize',
    label: 'Personalize',
    pillActive: 'bg-emerald-700 text-white',
  },
  {
    id: 'phone',
    label: 'Phone & Sync',
    pillActive: 'bg-sky-700 text-white',
  },
  {
    id: 'categorization',
    label: 'Categories & Rules',
    pillActive: 'bg-violet-700 text-white',
  },
  {
    id: 'data',
    label: 'Data & Backup',
    pillActive: 'bg-teal-700 text-white',
  },
  {
    id: 'advanced',
    label: 'Advanced & Legacy',
    pillActive: 'bg-[#16181D] text-white',
  },
];

export interface PersistedSettingsForm {
  aiToken: string;
  aiModel: string;
}
