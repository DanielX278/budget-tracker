import { ArrowUpRight, Download } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { triggerFileDownload } from '@/lib/backup-utils';
import {
  buildAndroidFolderEmailMacroDroidTemplateJson,
  buildAndroidFolderMacroDroidTemplateJson,
  buildAndroidFolderScreenMacroDroidTemplateJson,
} from '@/lib/mobileSyncSetup';

interface AutomationLink {
  name: string;
  blurb: string;
  href: string;
  cta: string;
  note?: string;
}

interface MacroDownloadItem {
  id: string;
  name: string;
  blurb: string;
  filename: string;
  build: () => string;
}

interface AutomationGroup {
  id: string;
  platform: 'iPhone' | 'Android';
  title: string;
  wash: string;
  links: AutomationLink[];
}

const MACRODROID_PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.arlosoft.macrodroid';

const IOS_GROUPS: AutomationGroup[] = [
  {
    id: 'ios-auto',
    platform: 'iPhone',
    title: 'Automatic',
    wash: 'bg-[#E7F8F0]',
    links: [
      {
        name: 'Wallet',
        blurb: 'Logs card and Apple Pay payments without opening the app.',
        href: 'https://www.icloud.com/shortcuts/bf3d2e0472ee4b1b8ddf97c764459ccc',
        cta: 'Get shortcut',
      },
    ],
  },
  {
    id: 'ios-receipts',
    platform: 'iPhone',
    title: 'Screenshots & receipts',
    wash: 'bg-[#F3EEFF]',
    links: [
      {
        name: 'OCR',
        blurb: 'Reads amount and merchant from the saved image.',
        note: 'Uses Apple Intelligence, 15 Pro onwards',
        href: 'https://www.icloud.com/shortcuts/cde0dc240fd048518035751bd12b078a',
        cta: 'Get shortcut',
      },
      {
        name: 'Save Screenshot to Shortcuts Folder',
        blurb: 'Alternative without Apple Intelligence.',
        href: 'https://www.icloud.com/shortcuts/dda280ca2892422d86be893f331b8703',
        cta: 'Get shortcut',
      },
    ],
  },
  {
    id: 'ios-manual',
    platform: 'iPhone',
    title: 'Log by hand',
    wash: 'bg-[#E8F4FD]',
    links: [
      {
        name: 'Registra Spesa',
        blurb: 'Siri asks for amount and description.',
        href: 'https://www.icloud.com/shortcuts/a283d6c418b742b28282f533070d888a',
        cta: 'Get shortcut',
      },
    ],
  },
];

const ANDROID_AUTO_MACROS: MacroDownloadItem[] = [
  {
    id: 'android-payments',
    name: 'Wallet & Bank Notifications',
    blurb: 'Logs Google Wallet and banking app notifications automatically.',
    filename: 'android-folder-payments.macro',
    build: () => buildAndroidFolderMacroDroidTemplateJson(),
  },
  {
    id: 'android-emails',
    name: 'Email Receipts',
    blurb: 'Captures receipt and invoice notifications from Gmail, Outlook, or Spark.',
    filename: 'android-folder-emails.macro',
    build: () => buildAndroidFolderEmailMacroDroidTemplateJson(),
  },
];

const ANDROID_RECEIPT_MACROS: MacroDownloadItem[] = [
  {
    id: 'android-screen',
    name: 'Read Screen (OCR)',
    blurb: 'Quick Settings tile that reads text from any receipt or checkout screen.',
    filename: 'android-folder-screen.macro',
    build: () => buildAndroidFolderScreenMacroDroidTemplateJson(),
  },
];

export function PhoneAutomationLinks({
  className,
  onOpenTemplateFiles,
}: {
  className?: string;
  onOpenTemplateFiles?: (platform?: 'ios' | 'android') => void;
}) {
  const handleDownloadMacro = (item: MacroDownloadItem) => {
    triggerFileDownload(item.filename, item.build(), 'application/json');
    toast.success(`Downloaded ${item.filename}`);
  };

  return (
    <div className={cn('space-y-4', className)}>
      {IOS_GROUPS.map((group) => (
        <section key={group.id} className={cn('rounded-3xl p-4 space-y-3', group.wash)}>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">{group.title}</h3>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground/70">
              {group.platform}
            </span>
          </div>
          <ul className="space-y-2">
            {group.links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="relative grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_1fr] gap-x-3 gap-y-1.5 rounded-2xl bg-white/85 hover:bg-white px-3.5 py-3 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="col-start-1 row-start-1 text-sm font-semibold text-foreground">{link.name}</span>
                  {link.note && (
                    <span className="absolute top-3 right-3.5 whitespace-nowrap text-xs leading-snug text-foreground/75">
                      {link.note}
                    </span>
                  )}
                  <span className="col-start-1 row-start-2 self-center text-xs leading-snug text-foreground/75">
                    {link.blurb}
                  </span>
                  <span className="col-start-2 row-span-2 row-start-1 self-center inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                    {link.cta}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {/* Android — Automatic (MacroDroid) */}
      <section className="rounded-3xl bg-[#FFF4E5] p-4 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">Automatic</h3>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground/70">
            Android
          </span>
        </div>
        <p className="text-xs leading-relaxed text-foreground/75">
          Install{' '}
          <a
            href={MACRODROID_PLAY_STORE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 font-semibold text-foreground underline underline-offset-2 hover:opacity-80"
          >
            MacroDroid on Play Store
            <ArrowUpRight className="h-3 w-3" />
          </a>{' '}
          first. Download a macro below, open <strong className="font-semibold text-foreground">MacroDroid → Export / Import → Import</strong>, then pick your banking apps and synced <code className="font-mono text-[11px] text-foreground">BudgetTracker/inbox</code> folder.
        </p>
        <ul className="space-y-2">
          {ANDROID_AUTO_MACROS.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleDownloadMacro(item)}
                className="w-full text-left grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_1fr] gap-x-3 gap-y-1.5 rounded-2xl bg-white/85 hover:bg-white px-3.5 py-3 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="col-start-1 row-start-1 text-sm font-semibold text-foreground">
                  {item.name}
                </span>
                <span className="col-start-1 row-start-2 self-center text-xs leading-snug text-foreground/75">
                  {item.blurb}
                </span>
                <span className="col-start-2 row-span-2 row-start-1 self-center inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                  Get macro
                  <Download className="h-3.5 w-3.5" />
                </span>
              </button>
            </li>
          ))}
        </ul>
        {onOpenTemplateFiles && (
          <button
            type="button"
            onClick={() => onOpenTemplateFiles('android')}
            className="text-xs font-semibold text-foreground/75 hover:text-foreground underline underline-offset-2 transition-colors"
          >
            Using Todoist instead? Open setup files
          </button>
        )}
      </section>

      {/* Android — Screenshots & receipts */}
      <section className="rounded-3xl bg-[#E6FAF6] p-4 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">Screenshots &amp; receipts</h3>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground/70">
            Android
          </span>
        </div>
        <ul className="space-y-2">
          {ANDROID_RECEIPT_MACROS.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleDownloadMacro(item)}
                className="w-full text-left grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_1fr] gap-x-3 gap-y-1.5 rounded-2xl bg-white/85 hover:bg-white px-3.5 py-3 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="col-start-1 row-start-1 text-sm font-semibold text-foreground">
                  {item.name}
                </span>
                <span className="col-start-1 row-start-2 self-center text-xs leading-snug text-foreground/75">
                  {item.blurb}
                </span>
                <span className="col-start-2 row-span-2 row-start-1 self-center inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                  Get macro
                  <Download className="h-3.5 w-3.5" />
                </span>
              </button>
            </li>
          ))}
          <li>
            <div className="rounded-2xl bg-white/85 px-3.5 py-3 space-y-1">
              <p className="text-sm font-semibold text-foreground">
                Share screenshots, photos &amp; PDFs
              </p>
              <p className="text-xs leading-snug text-foreground/75">
                No macro needed. Install Quick Capture in Chrome (Add to Home screen), then tap Share → Budget Tracker on any screenshot, photo, PDF invoice, or .eml file.
              </p>
            </div>
          </li>
        </ul>
      </section>
    </div>
  );
}
