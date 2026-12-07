import { useState, useEffect, useRef } from 'react';
import { Check, Copy, Mail, Receipt } from 'lucide-react';
import { toast } from 'sonner';
import { buildReceiptBookmarklet } from '@/lib/receiptImport';
import { Button } from '@/components/ui/button';
import {
  InfoBlock,
  InfoHeroBanner,
  InfoInlineCode,
  InfoLiveStatus,
  InfoNextCard,
} from '../InfoPrimitives';
import type { SetupRecipeId } from '../SetupRecipeDialog';
import type { InfoPageId } from '../infoTypes';

interface ReceiptsEmailPageProps {
  onNavigate: (page: InfoPageId, anchorId?: string) => void;
  onOpenRecipe: (recipe: SetupRecipeId) => void;
}

export function ReceiptsEmailPage({
  onNavigate,
  onOpenRecipe,
}: ReceiptsEmailPageProps) {
  const [copied, setCopied] = useState(false);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentAppUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const isLocalhost = currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1');
  const shareUrl = isLocalhost ? 'https://<your-username>.github.io/budget-tracker/' : currentAppUrl;
  const bookmarkletCode = buildReceiptBookmarklet(currentAppUrl || shareUrl);

  const bookmarkletRef = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => {
    if (bookmarkletRef.current) {
      bookmarkletRef.current.setAttribute('href', bookmarkletCode);
    }
  }, [bookmarkletCode]);

  const handleCopyBookmarklet = () => {
    void navigator.clipboard.writeText(bookmarkletCode).then(() => {
      setCopied(true);
      toast.success('Bookmarklet code copied');
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <article className="space-y-14">
      <InfoHeroBanner
        topicId="receipts-email"
        title="Receipts & Email"
        lead="Turn paper receipts, screenshots, checkout pages, and receipt emails into expenses—locally with zero accounts."
        status={<InfoLiveStatus tone="emerald">100% free &amp; private</InfoLiveStatus>}
      />

      {/* 1. Browser Bookmarklet */}
      <InfoBlock
        id="bookmarklet"
        title="1-click browser bookmarklet"
        subtitle="Works on Gmail, Outlook, iCloud Mail, or any checkout page—nothing leaves your computer."
      >
        <div className="rounded-2xl bg-amber-500/[0.09] dark:bg-amber-400/[0.09] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <p className="text-base leading-[1.65] text-foreground/85 max-w-md">
            Drag <strong className="font-semibold text-foreground">Log Receipt</strong> onto your bookmarks bar. Click it whenever you&apos;re viewing an order or receipt email.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              ref={bookmarkletRef}
              onClick={(e) => {
                e.preventDefault();
                toast.info('Drag this button onto your bookmarks bar, then click it on any receipt email!');
              }}
              draggable
              className="inline-flex items-center gap-2 rounded-full bg-amber-600 hover:bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white shadow-xs cursor-grab active:cursor-grabbing select-none transition-colors"
            >
              <Receipt className="h-4 w-4" />
              Log Receipt
            </a>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleCopyBookmarklet}
              className="gap-1.5"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy Code'}
            </Button>
          </div>
        </div>
      </InfoBlock>

      {/* 2. Paste & Share (Open Borderless 2-Column) */}
      <InfoBlock
        id="paste-and-share"
        title="Paste, drop, or share"
        subtitle="Totals are detected automatically while ignoring subtotals and order numbers."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-7 pt-1">
          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-amber-700 dark:text-amber-300">
              On your computer
            </h3>
            <p className="text-base leading-[1.7] text-muted-foreground">
              Open <strong className="font-medium text-foreground">Transactions → Import Receipt</strong>, then press{' '}
              <InfoInlineCode>⌘V</InfoInlineCode> to paste a screenshot or drop a receipt photo or{' '}
              <InfoInlineCode>.eml</InfoInlineCode> email file.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-amber-700 dark:text-amber-300">
              From your phone
            </h3>
            <p className="text-base leading-[1.7] text-muted-foreground">
              Tap <strong className="font-medium text-foreground">Share → Budget Tracker</strong> on Android, or use the iPhone Share Sheet Shortcut from{' '}
              <button
                type="button"
                onClick={() => onNavigate('phone-sync', 'hands-free-sync')}
                className="font-medium text-foreground underline underline-offset-4 cursor-pointer"
              >
                Phone Sync
              </button>
              .
            </p>
          </div>
        </div>
      </InfoBlock>

      {/* 3. Optional Automatic Email */}
      <InfoBlock
        id="auto-email"
        title="Want receipt emails imported automatically?"
        subtitle="Set up a 2-minute rule on iPhone Mail or Android MacroDroid. Duplicates with Apple Pay or Google Wallet are skipped automatically."
      >
        <div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenRecipe('auto-email')}
            className="gap-2"
          >
            <Mail className="h-4 w-4" />
            Open Automatic Email Setup
          </Button>
        </div>
      </InfoBlock>

      <InfoNextCard currentId="receipts-email" onNavigate={onNavigate} />
    </article>
  );
}
