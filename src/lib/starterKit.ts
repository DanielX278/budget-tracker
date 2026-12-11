/**
 * Builds downloadable, OS-tailored Phone Sync Starter Kits (.zip) containing
 * only real, ready-to-use assets: the `BudgetTracker/inbox/` folder structure,
 * MacroDroid `.macro` files, and any signed `.shortcut` files hosted under
 * `public/integrations/ios/`.
 */

import type { DesktopOs, PhoneOs } from './phoneSetupChecklist';
import type { SyncDeliveryChannel } from '@/components/info/pages/PhoneSyncTriggerGuides';
import {
  buildAndroidEmailMacroDroidTemplateJson,
  buildAndroidFolderEmailMacroDroidTemplateJson,
  buildAndroidFolderMacroDroidTemplateJson,
  buildAndroidFolderScreenMacroDroidTemplateJson,
  buildAndroidTodoistScreenMacroDroidTemplateJson,
  buildMacroDroidTemplateJson,
} from './mobileSyncSetup';
import { buildZipBlob, type ZipEntry } from './zipBuilder';

export interface StarterKitOptions {
  phoneOs: PhoneOs;
  desktopOs: DesktopOs;
  channel: SyncDeliveryChannel;
  todoistToken: string;
  todoistInboxId: string;
  appUrl: string;
}

export interface StarterKitItem {
  path: string;
  description: string;
  kind: 'folder' | 'macro' | 'shortcut' | 'template' | 'readme';
}

export interface IosShortcutLinkEntry {
  id: 'apple-pay' | 'screen-capture' | 'siri' | 'share-sheet';
  label: string;
  channel: SyncDeliveryChannel;
  icloudUrl: string;
  signedFile: string;
}

/**
 * Registry of optional signed `.shortcut` files (in `public/integrations/ios/`)
 * and iCloud Shortcut share links. Leave `icloudUrl` empty until published.
 */
export const IOS_SHORTCUT_LINKS: IosShortcutLinkEntry[] = [
  {
    id: 'apple-pay',
    label: 'Apple Pay -> Synced Folder',
    channel: 'folder',
    icloudUrl: '',
    signedFile: 'BudgetTracker-ApplePay-Folder.shortcut',
  },
  {
    id: 'screen-capture',
    label: 'Screen Scraper -> Synced Folder',
    channel: 'folder',
    icloudUrl: '',
    signedFile: 'BudgetTracker-ScreenScraper-Folder.shortcut',
  },
  {
    id: 'siri',
    label: 'Siri Voice -> Synced Folder',
    channel: 'folder',
    icloudUrl: '',
    signedFile: 'BudgetTracker-Siri-Folder.shortcut',
  },
  {
    id: 'share-sheet',
    label: 'Share Sheet -> Budget Tracker',
    channel: 'folder',
    icloudUrl: '',
    signedFile: 'BudgetTracker-ShareSheet.shortcut',
  },
  {
    id: 'apple-pay',
    label: 'Apple Pay -> Todoist',
    channel: 'todoist',
    icloudUrl: '',
    signedFile: 'BudgetTracker-ApplePay-Todoist.shortcut',
  },
  {
    id: 'screen-capture',
    label: 'Screen Scraper -> Todoist',
    channel: 'todoist',
    icloudUrl: '',
    signedFile: 'BudgetTracker-ScreenScraper-Todoist.shortcut',
  },
  {
    id: 'siri',
    label: 'Siri Voice -> Todoist',
    channel: 'todoist',
    icloudUrl: '',
    signedFile: 'BudgetTracker-Siri-Todoist.shortcut',
  },
  {
    id: 'share-sheet',
    label: 'Share Sheet -> Budget Tracker',
    channel: 'todoist',
    icloudUrl: '',
    signedFile: 'BudgetTracker-ShareSheet.shortcut',
  },
];

export function hasStarterKitDownload(options: StarterKitOptions): boolean {
  if (options.channel === 'folder' || options.phoneOs === 'android') {
    return true;
  }
  return IOS_SHORTCUT_LINKS.some(
    entry => entry.channel === options.channel && entry.icloudUrl.trim().length > 0,
  );
}

export function getStarterKitFilename(options: StarterKitOptions): string {
  const phoneLabel = options.phoneOs === 'ios' ? 'iPhone' : 'Android';
  const desktopLabel = options.desktopOs === 'mac' ? 'Mac' : 'Windows';
  const channelLabel = options.channel === 'folder' ? 'Folder' : 'Todoist';
  return `BudgetTracker-${phoneLabel}-${desktopLabel}-${channelLabel}-Kit.zip`;
}

export function getStarterKitManifest(options: StarterKitOptions): StarterKitItem[] {
  const items: StarterKitItem[] = [];

  if (options.channel === 'folder') {
    items.push({
      path: 'BudgetTracker/inbox/',
      description:
        options.phoneOs === 'ios'
          ? 'Ready-to-use Vault folder — move BudgetTracker/ into iCloud Drive and select it in Settings.'
          : 'Ready-to-use Vault folder — move BudgetTracker/ into your synced drive and select it in Settings.',
      kind: 'folder',
    });
  }

  if (options.phoneOs === 'android') {
    if (options.channel === 'folder') {
      items.push(
        {
          path: 'android-folder-payments.macro',
          description: 'MacroDroid macro that saves Google Wallet & banking notifications into BudgetTracker/inbox/.',
          kind: 'macro',
        },
        {
          path: 'android-folder-emails.macro',
          description: 'MacroDroid macro that saves receipt email notifications into BudgetTracker/inbox/.',
          kind: 'macro',
        },
        {
          path: 'android-folder-screen.macro',
          description: 'MacroDroid Quick Settings tile that reads text from the current screen into BudgetTracker/inbox/.',
          kind: 'macro',
        },
      );
    } else {
      items.push(
        {
          path: 'android-todoist-sync.macro',
          description: 'Pre-filled MacroDroid macro that forwards Google Wallet & banking notifications to Todoist.',
          kind: 'macro',
        },
        {
          path: 'android-email-sync.macro',
          description: 'Pre-filled MacroDroid macro that forwards receipt email notifications to Todoist.',
          kind: 'macro',
        },
        {
          path: 'android-todoist-screen.macro',
          description: 'Pre-filled MacroDroid Quick Settings tile that reads text from the current screen to Todoist.',
          kind: 'macro',
        },
      );
    }
  }

  return items;
}

function resolveBaseUrl(): string {
  const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const raw = metaEnv?.BASE_URL ?? '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

async function fetchSignedIosShortcuts(
  channel: SyncDeliveryChannel,
): Promise<Array<{ signedFile: string; bytes: Uint8Array }>> {
  if (typeof fetch !== 'function') {
    return [];
  }

  const baseUrl = resolveBaseUrl();
  const matchingLinks = IOS_SHORTCUT_LINKS.filter(entry => entry.channel === channel);
  const seenFiles = new Set<string>();
  const uniqueLinks = matchingLinks.filter(entry => {
    if (seenFiles.has(entry.signedFile)) return false;
    seenFiles.add(entry.signedFile);
    return true;
  });

  const results = await Promise.all(
    uniqueLinks.map(async entry => {
      try {
        const res = await fetch(`${baseUrl}integrations/ios/${entry.signedFile}`);
        if (!res.ok) return null;

        // Guard against Vite / SPA fallback returning index.html with 200 OK
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/html')) return null;

        const buffer = await res.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        if (bytes.length === 0) return null;

        return { signedFile: entry.signedFile, bytes };
      } catch {
        return null;
      }
    }),
  );

  return results.filter((item): item is NonNullable<typeof item> => item !== null);
}

/**
 * Builds the full list of `ZipEntry` records for a starter kit (used by `downloadStarterKit`
 * and directly testable in Node).
 */
export function buildStarterKitZipEntries(
  options: StarterKitOptions,
  signedShortcuts: Array<{ signedFile: string; bytes: Uint8Array }> = [],
): ZipEntry[] {
  const entries: ZipEntry[] = [];

  if (options.channel === 'folder') {
    // Hidden `.keep` ensures macOS/Windows unzip tools always materialize `BudgetTracker/inbox/`
    // while `vaultFolderSync.ts` ignores dotfiles automatically.
    entries.push(
      { path: 'BudgetTracker/', isDirectory: true },
      { path: 'BudgetTracker/inbox/', isDirectory: true },
      { path: 'BudgetTracker/inbox/.keep', data: '' },
    );
  }

  if (options.phoneOs === 'android') {
    if (options.channel === 'folder') {
      entries.push(
        {
          path: 'android-folder-payments.macro',
          data: buildAndroidFolderMacroDroidTemplateJson(),
        },
        {
          path: 'android-folder-emails.macro',
          data: buildAndroidFolderEmailMacroDroidTemplateJson(),
        },
        {
          path: 'android-folder-screen.macro',
          data: buildAndroidFolderScreenMacroDroidTemplateJson(),
        },
      );
    } else {
      entries.push(
        {
          path: 'android-todoist-sync.macro',
          data: buildMacroDroidTemplateJson(options.todoistToken, options.todoistInboxId),
        },
        {
          path: 'android-email-sync.macro',
          data: buildAndroidEmailMacroDroidTemplateJson(options.todoistToken, options.todoistInboxId),
        },
        {
          path: 'android-todoist-screen.macro',
          data: buildAndroidTodoistScreenMacroDroidTemplateJson(options.todoistToken, options.todoistInboxId),
        },
      );
    }
  } else {
    for (const shortcut of signedShortcuts) {
      entries.push({
        path: shortcut.signedFile,
        data: shortcut.bytes,
      });
    }
  }

  return entries;
}

export async function downloadStarterKit(options: StarterKitOptions): Promise<{
  filename: string;
  fileCount: number;
  includedSignedShortcuts: number;
}> {
  const signedShortcuts =
    options.phoneOs === 'ios' ? await fetchSignedIosShortcuts(options.channel) : [];

  const entries = buildStarterKitZipEntries(options, signedShortcuts);
  const filename = getStarterKitFilename(options);

  if (entries.length === 0) {
    return {
      filename,
      fileCount: 0,
      includedSignedShortcuts: 0,
    };
  }

  const blob = buildZipBlob(entries);

  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    URL.revokeObjectURL(url);
  }

  const visibleFiles = entries.filter(
    e => !e.isDirectory && !e.path.endsWith('/') && !e.path.endsWith('/.keep') && e.path !== '.keep',
  ).length;
  const fileCount = visibleFiles + (options.channel === 'folder' ? 1 : 0);

  return {
    filename,
    fileCount,
    includedSignedShortcuts: signedShortcuts.length,
  };
}
