import type { PairingConfig, SyncConnectionState } from '@/lib/phoneSync';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';

export type InfoTopicId =
  | 'getting-started'
  | 'phone-sync'
  | 'receipts-email'
  | 'categorization-ai'
  | 'privacy-backups'
  | 'self-hosting';

export type InfoPageId = 'hub' | InfoTopicId;

export interface InfoAreaProps {
  initialPage?: InfoPageId;
  onOpenSettings: (tab: SettingsTabInput) => void;
  onLaunchOnboarding: () => void;
  onResumeOnboarding?: () => void;
  onBack: () => void;
  phoneSyncState?: SyncConnectionState;
  connectedPhones?: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
  sync?: SyncCoordinatorState;
}

export interface InfoTopicTheme {
  cardBg: string;
  heroBg: string;
  softBand: string;
  accentText: string;
  pillActive: string;
  dot: string;
}

export const TOPIC_THEMES: Record<InfoTopicId, InfoTopicTheme> = {
  'getting-started': {
    cardBg: 'bg-emerald-50/90 hover:bg-emerald-100/75 dark:bg-emerald-950/35 dark:hover:bg-emerald-950/55',
    heroBg: 'bg-emerald-50/90 dark:bg-emerald-950/35',
    softBand: 'bg-emerald-500/[0.08] dark:bg-emerald-400/[0.09]',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    pillActive: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950',
    dot: 'bg-emerald-500',
  },
  'phone-sync': {
    cardBg: 'bg-sky-50/90 hover:bg-sky-100/75 dark:bg-sky-950/35 dark:hover:bg-sky-950/55',
    heroBg: 'bg-sky-50/90 dark:bg-sky-950/35',
    softBand: 'bg-sky-500/[0.08] dark:bg-sky-400/[0.09]',
    accentText: 'text-sky-700 dark:text-sky-300',
    pillActive: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-sky-950',
    dot: 'bg-sky-500',
  },
  'receipts-email': {
    cardBg: 'bg-amber-50/90 hover:bg-amber-100/75 dark:bg-amber-950/35 dark:hover:bg-amber-950/55',
    heroBg: 'bg-amber-50/90 dark:bg-amber-950/35',
    softBand: 'bg-amber-500/[0.09] dark:bg-amber-400/[0.09]',
    accentText: 'text-amber-700 dark:text-amber-300',
    pillActive: 'bg-amber-600 text-white dark:bg-amber-500 dark:text-amber-950',
    dot: 'bg-amber-500',
  },
  'categorization-ai': {
    cardBg: 'bg-violet-50/90 hover:bg-violet-100/75 dark:bg-violet-950/35 dark:hover:bg-violet-950/55',
    heroBg: 'bg-violet-50/90 dark:bg-violet-950/35',
    softBand: 'bg-violet-500/[0.08] dark:bg-violet-400/[0.09]',
    accentText: 'text-violet-700 dark:text-violet-300',
    pillActive: 'bg-violet-600 text-white dark:bg-violet-500 dark:text-violet-950',
    dot: 'bg-violet-500',
  },
  'privacy-backups': {
    cardBg: 'bg-teal-50/90 hover:bg-teal-100/75 dark:bg-teal-950/35 dark:hover:bg-teal-950/55',
    heroBg: 'bg-teal-50/90 dark:bg-teal-950/35',
    softBand: 'bg-teal-500/[0.08] dark:bg-teal-400/[0.09]',
    accentText: 'text-teal-700 dark:text-teal-300',
    pillActive: 'bg-teal-600 text-white dark:bg-teal-500 dark:text-teal-950',
    dot: 'bg-teal-500',
  },
  'self-hosting': {
    cardBg: 'bg-rose-50/85 hover:bg-rose-100/70 dark:bg-rose-950/30 dark:hover:bg-rose-950/50',
    heroBg: 'bg-rose-50/85 dark:bg-rose-950/30',
    softBand: 'bg-rose-500/[0.07] dark:bg-rose-400/[0.08]',
    accentText: 'text-rose-700 dark:text-rose-300',
    pillActive: 'bg-rose-600 text-white dark:bg-rose-500 dark:text-rose-950',
    dot: 'bg-rose-500',
  },
};

export interface InfoTopicAnchor {
  id: string;
  label: string;
  keywords: string[];
}

export interface InfoTopicMeta {
  id: InfoTopicId;
  title: string;
  shortTitle: string;
  summary: string;
  section: 'core' | 'owner';
  keywords: string[];
  anchors: InfoTopicAnchor[];
}

export const INFO_TOPICS: InfoTopicMeta[] = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    shortTitle: 'Basics',
    summary: 'Currencies, accounts, and a 30-second tour of the app.',
    section: 'core',
    keywords: [
      'start',
      'setup',
      'wizard',
      'onboarding',
      'currency',
      'currencies',
      'exchange',
      'rates',
      'accounts',
      'bank',
      'reconcile',
      'balance',
      'dashboard',
      'forecast',
      'projection',
      'transactions',
      'needs review',
      'recurring',
      'projects',
      'estimates',
      'analytics',
      'charts',
    ],
    anchors: [
      { id: 'quick-setup', label: '3-Step Setup', keywords: ['currency', 'accounts', 'reconcile', 'wizard', 'setup'] },
      { id: 'app-tour', label: 'App Tour', keywords: ['dashboard', 'forecast', 'transactions', 'projects', 'estimates', 'recurring', 'analytics'] },
    ],
  },
  {
    id: 'phone-sync',
    title: 'Phone Sync',
    shortTitle: 'Phone Sync',
    summary: 'Log cash via QR or automate Apple Pay, Google Wallet, and Siri.',
    section: 'core',
    keywords: [
      'phone',
      'mobile',
      'sync',
      'qr',
      'pair',
      'pairing',
      'quick capture',
      'cash',
      'iphone',
      'ios',
      'android',
      'apple pay',
      'google wallet',
      'siri',
      'voice',
      'shortcuts',
      'macrodroid',
      'vault',
      'folder',
      'icloud',
      'onedrive',
      'google drive',
      'syncthing',
      'todoist',
      'safari',
      'firefox',
      'webrtc',
      'p2p',
      'offline',
    ],
    anchors: [
      { id: 'quick-capture', label: 'QR Quick Capture', keywords: ['qr', 'scan', 'pair', 'cash', 'camera', 'webrtc', 'p2p'] },
      { id: 'hands-free-sync', label: 'Hands-Free Auto-Sync', keywords: ['apple pay', 'google wallet', 'siri', 'shortcuts', 'macrodroid', 'vault', 'folder', 'icloud', 'onedrive', 'syncthing', 'todoist'] },
    ],
  },
  {
    id: 'receipts-email',
    title: 'Receipts & Email',
    shortTitle: 'Receipts',
    summary: 'Import photos, pasted screenshots, checkout pages, and receipt emails.',
    section: 'core',
    keywords: [
      'receipt',
      'receipts',
      'photo',
      'screenshot',
      'screenshots',
      'paste',
      'cmd+v',
      'email',
      'mail',
      'gmail',
      'outlook',
      'bookmarklet',
      'share sheet',
      'eml',
      'invoice',
      'imap',
      'macrodroid',
      'ios mail',
    ],
    anchors: [
      { id: 'bookmarklet', label: 'Browser Bookmarklet', keywords: ['bookmarklet', 'bookmark', 'gmail', 'outlook', 'checkout'] },
      { id: 'paste-and-share', label: 'Paste & Share', keywords: ['paste', 'screenshot', 'eml', 'photo', 'share', 'android', 'iphone'] },
      { id: 'auto-email', label: 'Automatic Email', keywords: ['email', 'mail', 'ios 17', 'macrodroid', 'imap', 'auto'] },
    ],
  },
  {
    id: 'categorization-ai',
    title: 'Smart Rules & AI',
    shortTitle: 'Rules & AI',
    summary: 'Instant offline keywords & OCR, plus optional free Gemini AI.',
    section: 'core',
    keywords: [
      'ai',
      'gemini',
      'google ai studio',
      'api key',
      'ocr',
      'tesseract',
      'vision',
      'categorize',
      'categorization',
      'categories',
      'keywords',
      'rules',
      'merchant',
      'tester',
      'playground',
      'offline',
    ],
    anchors: [
      { id: 'how-matching-works', label: 'Local First, AI Optional', keywords: ['keywords', 'ocr', 'tesseract', 'gemini', 'vision', 'api key'] },
      { id: 'live-tester', label: 'Live Tester', keywords: ['tester', 'playground', 'keywords', 'settings'] },
    ],
  },
  {
    id: 'privacy-backups',
    title: 'Privacy & Backups',
    shortTitle: 'Privacy',
    summary: 'Where your data lives, auto-saving to disk, and 1-click exports.',
    section: 'core',
    keywords: [
      'privacy',
      'private',
      'security',
      'storage',
      'local',
      'indexeddb',
      'sqlite',
      'vault',
      'disk',
      'backup',
      'backups',
      'export',
      'restore',
      'json',
      'csv',
      'tabs',
      'server',
      'cloud',
    ],
    anchors: [
      { id: 'disk-vault', label: 'Auto-Save Folder', keywords: ['vault', 'sqlite', 'icloud', 'onedrive', 'google drive', 'syncthing', 'folder'] },
      { id: 'exports', label: 'Exports & Backups', keywords: ['backup', 'export', 'json', 'sqlite', 'csv', 'restore'] },
    ],
  },
  {
    id: 'self-hosting',
    title: 'Self-Hosting & Sharing',
    shortTitle: 'Host & Share',
    summary: 'Publish your own free HTTPS link and invite friends safely.',
    section: 'owner',
    keywords: [
      'share',
      'friend',
      'invite',
      'host',
      'self-host',
      'deploy',
      'github pages',
      'cloudflare',
      'https',
      'pwa',
      'localhost',
      'go-live',
      'checklist',
      'migrate',
    ],
    anchors: [
      { id: 'share-friend', label: 'Share with a Friend', keywords: ['share', 'friend', 'invite', 'message', 'link'] },
      { id: 'go-live', label: 'Go-Live Checklist', keywords: ['github', 'pages', 'deploy', 'https', 'localhost', 'checklist', 'migrate'] },
    ],
  },
];

export const CORE_TOPICS = INFO_TOPICS.filter((t) => t.section === 'core');
export const OWNER_TOPICS = INFO_TOPICS.filter((t) => t.section === 'owner');
