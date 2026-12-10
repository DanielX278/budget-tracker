import type { ReactNode } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Bell,
  CheckCircle2,
  CreditCard,
  FileCode2,
  FolderDown,
  Globe,
  Link2,
  Mail,
  Mic,
  ScanText,
  Send,
  Share2,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DesktopOs } from '@/lib/phoneSetupChecklist';
import type { SyncDeliveryChannel } from './PhoneSyncTriggerGuides';

type NodeTone = 'trigger-ios' | 'trigger-android' | 'action' | 'dest';

interface FlowNodeSpec {
  id: string;
  role: string;
  title: string;
  icon: ReactNode;
  tone: NodeTone;
  chips?: Array<{
    label: string;
    variant?: 'neutral' | 'blue' | 'off' | 'code' | 'emerald';
  }>;
}

const TONE_STYLES: Record<
  NodeTone,
  { card: string; badge: string; iconWrap: string }
> = {
  'trigger-ios': {
    card: 'border-violet-500/25 bg-violet-500/[0.04] dark:bg-violet-400/[0.06]',
    badge: 'text-violet-700 dark:text-violet-300',
    iconWrap: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  },
  'trigger-android': {
    card: 'border-rose-500/25 bg-rose-500/[0.04] dark:bg-rose-400/[0.06]',
    badge: 'text-rose-700 dark:text-rose-300',
    iconWrap: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  },
  action: {
    card: 'border-sky-500/25 bg-sky-500/[0.04] dark:bg-sky-400/[0.06]',
    badge: 'text-sky-700 dark:text-sky-300',
    iconWrap: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
  },
  dest: {
    card: 'border-emerald-500/30 bg-emerald-500/[0.05] dark:bg-emerald-400/[0.07]',
    badge: 'text-emerald-700 dark:text-emerald-300',
    iconWrap: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  },
};

const CHIP_STYLES: Record<
  NonNullable<NonNullable<FlowNodeSpec['chips']>[number]['variant']>,
  string
> = {
  neutral: 'bg-background/85 border-border/70 text-muted-foreground',
  blue: 'bg-sky-500/12 border-sky-500/25 text-sky-700 dark:text-sky-300 font-medium',
  off: 'bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-300 font-mono',
  code: 'bg-foreground/[0.06] border-border/70 text-foreground/85 font-mono',
  emerald: 'bg-emerald-500/12 border-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-medium',
};

function TriggerFlowDiagram({
  caption,
  platformLabel,
  nodes,
}: {
  caption: string;
  platformLabel: string;
  nodes: FlowNodeSpec[];
}) {
  return (
    <figure
      aria-label={caption}
      className="rounded-2xl border border-border/65 bg-muted/20 p-3.5 sm:p-4 space-y-2.5 select-none"
    >
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-muted-foreground">
          {platformLabel}
        </span>
        <span className="text-[10.5px] font-mono text-muted-foreground/75">
          {nodes.length} steps
        </span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-stretch gap-2">
        {nodes.map((node, index) => {
          const style = TONE_STYLES[node.tone];
          return (
            <div
              key={node.id}
              className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0"
            >
              <div
                className={cn(
                  'flex-1 min-w-0 rounded-xl border px-3 py-2.5 flex flex-col justify-between gap-2 bg-background/85',
                  style.card,
                )}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'w-7 h-7 rounded-lg shrink-0 flex items-center justify-center mt-0.5',
                      style.iconWrap,
                    )}
                  >
                    {node.icon}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={cn(
                        'text-[10px] font-mono font-semibold uppercase tracking-wider leading-none',
                        style.badge,
                      )}
                    >
                      {node.role}
                    </div>
                    <div className="text-[13px] font-semibold text-foreground leading-snug mt-1">
                      {node.title}
                    </div>
                  </div>
                </div>

                {node.chips && node.chips.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {node.chips.map((chip) => (
                      <span
                        key={chip.label}
                        className={cn(
                          'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10.5px] leading-tight',
                          CHIP_STYLES[chip.variant ?? 'neutral'],
                        )}
                      >
                        {chip.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {index < nodes.length - 1 && (
                <div
                  aria-hidden="true"
                  className="flex items-center justify-center text-muted-foreground/55 shrink-0"
                >
                  <ArrowRight className="hidden sm:block h-4 w-4" />
                  <ArrowDown className="sm:hidden h-3.5 w-3.5" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </figure>
  );
}

/* -------------------------------------------------------------------------- */
/*  iPhone — Apple Shortcuts Diagrams                                         */
/* -------------------------------------------------------------------------- */

function iosDestinationAction(
  channel: SyncDeliveryChannel,
  desktopOs: DesktopOs,
): FlowNodeSpec[] {
  if (channel === 'folder') {
    return [
      {
        id: 'save-file',
        role: 'Action',
        title: 'Save File',
        icon: <FolderDown className="h-3.5 w-3.5" />,
        tone: 'action',
        chips: [
          { label: 'Ask: OFF', variant: 'off' },
          { label: 'Overwrite: OFF', variant: 'off' },
          { label: 'inbox/', variant: 'code' },
        ],
      },
      {
        id: 'dest-folder',
        role: 'Auto-Import',
        title: desktopOs === 'win' ? 'iCloud (Win)' : 'iCloud Drive',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        tone: 'dest',
        chips: [{ label: '→ processed/', variant: 'emerald' }],
      },
    ];
  }

  return [
    {
      id: 'post-url',
      role: 'Action',
      title: 'Get Contents of URL',
      icon: <Globe className="h-3.5 w-3.5" />,
      tone: 'action',
      chips: [
        { label: 'POST', variant: 'code' },
        { label: 'Bearer', variant: 'neutral' },
        { label: 'Body: File', variant: 'blue' },
      ],
    },
    {
      id: 'dest-todoist',
      role: 'Auto-Import',
      title: 'Todoist Inbox',
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      tone: 'dest',
      chips: [{ label: 'Desktop syncs', variant: 'emerald' }],
    },
  ];
}

export function IosApplePayDiagram({
  channel,
  desktopOs,
}: {
  channel: SyncDeliveryChannel;
  desktopOs: DesktopOs;
}) {
  return (
    <TriggerFlowDiagram
      platformLabel="Apple Shortcuts · Automation"
      caption={`Apple Pay automation flow to ${channel === 'folder' ? 'Synced Folder' : 'Todoist'}`}
      nodes={[
        {
          id: 'trigger',
          role: 'Trigger',
          title: 'Transaction',
          icon: <CreditCard className="h-3.5 w-3.5" />,
          tone: 'trigger-ios',
          chips: [{ label: 'Run Immediately', variant: 'neutral' }],
        },
        {
          id: 'text',
          role: 'Action',
          title: 'Text (JSON)',
          icon: <FileCode2 className="h-3.5 w-3.5" />,
          tone: 'action',
          chips: [
            { label: 'Amount', variant: 'blue' },
            { label: 'Merchant', variant: 'blue' },
            { label: 'Card', variant: 'blue' },
          ],
        },
        ...iosDestinationAction(channel, desktopOs),
      ]}
    />
  );
}

export function IosScreenCaptureDiagram({
  channel,
  desktopOs,
}: {
  channel: SyncDeliveryChannel;
  desktopOs: DesktopOs;
}) {
  const destinationNodes: FlowNodeSpec[] =
    channel === 'folder'
      ? iosDestinationAction(channel, desktopOs)
      : [
          {
            id: 'post-url',
            role: 'Action',
            title: 'Get Contents of URL',
            icon: <Globe className="h-3.5 w-3.5" />,
            tone: 'action',
            chips: [
              { label: 'POST', variant: 'code' },
              { label: 'Bearer', variant: 'neutral' },
              { label: 'Body: JSON', variant: 'blue' },
            ],
          },
          {
            id: 'dest-todoist',
            role: 'Auto-Import',
            title: 'Todoist Inbox',
            icon: <CheckCircle2 className="h-3.5 w-3.5" />,
            tone: 'dest',
            chips: [{ label: 'Desktop syncs', variant: 'emerald' }],
          },
        ];

  return (
    <TriggerFlowDiagram
      platformLabel="Apple Shortcuts · 1-Tap Screen Scraper"
      caption={`iPhone screen scraper flow to ${channel === 'folder' ? 'Synced Folder' : 'Todoist'}`}
      nodes={[
        {
          id: 'trigger',
          role: '1-Tap Trigger',
          title: 'Take Screenshot',
          icon: <Smartphone className="h-3.5 w-3.5" />,
          tone: 'trigger-ios',
          chips: [
            { label: 'Back Tap', variant: 'neutral' },
            { label: 'Action Button', variant: 'neutral' },
          ],
        },
        {
          id: 'ocr',
          role: 'Action',
          title: 'Extract Text',
          icon: <ScanText className="h-3.5 w-3.5" />,
          tone: 'action',
          chips: [
            { label: 'Text from Image', variant: 'blue' },
            { label: 'Offline OCR', variant: 'emerald' },
          ],
        },
        ...destinationNodes,
      ]}
    />
  );
}

export function IosEmailDiagram({
  channel,
  desktopOs,
}: {
  channel: SyncDeliveryChannel;
  desktopOs: DesktopOs;
}) {
  return (
    <TriggerFlowDiagram
      platformLabel="Apple Shortcuts · Mail Automation"
      caption={`iOS Mail receipt automation flow to ${channel === 'folder' ? 'Synced Folder' : 'Todoist'}`}
      nodes={[
        {
          id: 'trigger',
          role: 'Trigger',
          title: 'Email',
          icon: <Mail className="h-3.5 w-3.5" />,
          tone: 'trigger-ios',
          chips: [
            { label: 'Subject: receipt', variant: 'code' },
            { label: 'Run Immediately', variant: 'neutral' },
          ],
        },
        {
          id: 'text',
          role: 'Action',
          title: 'Text (JSON)',
          icon: <FileCode2 className="h-3.5 w-3.5" />,
          tone: 'action',
          chips: [
            { label: 'Subject', variant: 'blue' },
            { label: 'Sender', variant: 'blue' },
            { label: 'Content', variant: 'blue' },
          ],
        },
        ...iosDestinationAction(channel, desktopOs),
      ]}
    />
  );
}

export function IosSiriDiagram({
  channel,
  desktopOs,
}: {
  channel: SyncDeliveryChannel;
  desktopOs: DesktopOs;
}) {
  return (
    <TriggerFlowDiagram
      platformLabel="Apple Shortcuts · Siri Shortcut"
      caption={`Siri Log Expense flow to ${channel === 'folder' ? 'Synced Folder' : 'Todoist'}`}
      nodes={[
        {
          id: 'trigger',
          role: 'Voice',
          title: 'Ask for Input',
          icon: <Mic className="h-3.5 w-3.5" />,
          tone: 'trigger-ios',
          chips: [{ label: '“12.50 coffee cash”', variant: 'neutral' }],
        },
        {
          id: 'text',
          role: 'Action',
          title: 'Text (JSON)',
          icon: <FileCode2 className="h-3.5 w-3.5" />,
          tone: 'action',
          chips: [
            { label: 'Provided Input', variant: 'blue' },
            { label: 'Date', variant: 'blue' },
          ],
        },
        ...iosDestinationAction(channel, desktopOs),
      ]}
    />
  );
}

export function IosShareSheetDiagram({
  channel,
  desktopOs,
}: {
  channel: SyncDeliveryChannel;
  desktopOs: DesktopOs;
}) {
  if (channel === 'folder') {
    return (
      <TriggerFlowDiagram
        platformLabel="Apple Shortcuts · Share Sheet"
        caption="Share Sheet shortcut flow to Synced Folder"
        nodes={[
          {
            id: 'trigger',
            role: 'Share Sheet',
            title: 'Shortcut Input',
            icon: <Share2 className="h-3.5 w-3.5" />,
            tone: 'trigger-ios',
            chips: [
              { label: 'Images', variant: 'neutral' },
              { label: 'Text', variant: 'neutral' },
              { label: 'PDFs', variant: 'neutral' },
            ],
          },
          {
            id: 'save',
            role: 'Action',
            title: 'Save File',
            icon: <FolderDown className="h-3.5 w-3.5" />,
            tone: 'action',
            chips: [
              { label: 'Ask: OFF', variant: 'off' },
              { label: 'Overwrite: OFF', variant: 'off' },
              { label: 'inbox/', variant: 'code' },
            ],
          },
          {
            id: 'dest',
            role: 'Auto-Import',
            title: desktopOs === 'win' ? 'iCloud (Win)' : 'iCloud Drive',
            icon: <Sparkles className="h-3.5 w-3.5" />,
            tone: 'dest',
            chips: [{ label: 'OCR / Vision', variant: 'emerald' }],
          },
        ]}
      />
    );
  }

  return (
    <TriggerFlowDiagram
      platformLabel="Apple Shortcuts · Share Sheet"
      caption="Share Sheet shortcut flow via browser URL"
      nodes={[
        {
          id: 'trigger',
          role: 'Share Sheet',
          title: 'Shortcut Input',
          icon: <Share2 className="h-3.5 w-3.5" />,
          tone: 'trigger-ios',
          chips: [
            { label: 'Images', variant: 'neutral' },
            { label: 'Text', variant: 'neutral' },
            { label: 'PDFs', variant: 'neutral' },
          ],
        },
        {
          id: 'encode',
          role: 'Action',
          title: 'URL Encode',
          icon: <Link2 className="h-3.5 w-3.5" />,
          tone: 'action',
          chips: [{ label: 'Shortcut Input', variant: 'blue' }],
        },
        {
          id: 'open',
          role: 'Action',
          title: 'Open URLs',
          icon: <Send className="h-3.5 w-3.5" />,
          tone: 'dest',
          chips: [{ label: '#import=…', variant: 'emerald' }],
        },
      ]}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  Android — MacroDroid Diagrams                                             */
/* -------------------------------------------------------------------------- */

export function AndroidPaymentsDiagram({
  channel,
}: {
  channel: SyncDeliveryChannel;
}) {
  return (
    <TriggerFlowDiagram
      platformLabel="MacroDroid · Payments (.macro)"
      caption={`MacroDroid payment notification flow to ${channel === 'folder' ? 'Synced Folder' : 'Todoist'}`}
      nodes={[
        {
          id: 'trigger',
          role: 'Trigger',
          title: 'Notification',
          icon: <Bell className="h-3.5 w-3.5" />,
          tone: 'trigger-android',
          chips: [
            { label: 'Google Wallet', variant: 'neutral' },
            { label: 'Banks', variant: 'neutral' },
          ],
        },
        channel === 'folder'
          ? {
              id: 'action',
              role: 'Action',
              title: 'Write to File',
              icon: <FolderDown className="h-3.5 w-3.5" />,
              tone: 'action',
              chips: [
                { label: 'inbox/', variant: 'code' },
                { label: 'Syncthing / Drive', variant: 'neutral' },
              ],
            }
          : {
              id: 'action',
              role: 'Action',
              title: 'HTTP Request',
              icon: <Globe className="h-3.5 w-3.5" />,
              tone: 'action',
              chips: [
                { label: 'POST', variant: 'code' },
                { label: 'Pre-filled', variant: 'blue' },
              ],
            },
        {
          id: 'dest',
          role: 'Auto-Import',
          title: channel === 'folder' ? 'Desktop Vault' : 'Todoist Inbox',
          icon: <CheckCircle2 className="h-3.5 w-3.5" />,
          tone: 'dest',
          chips: [{ label: 'Auto-parsed', variant: 'emerald' }],
        },
      ]}
    />
  );
}

export function AndroidEmailDiagram({
  channel,
  todoistMode,
}: {
  channel: SyncDeliveryChannel;
  todoistMode: 'notif' | 'imap';
}) {
  if (channel === 'folder') {
    return (
      <TriggerFlowDiagram
        platformLabel="MacroDroid · Email (.macro)"
        caption="MacroDroid email notification flow to Synced Folder"
        nodes={[
          {
            id: 'trigger',
            role: 'Trigger',
            title: 'Notification',
            icon: <Mail className="h-3.5 w-3.5" />,
            tone: 'trigger-android',
            chips: [
              { label: 'Gmail / Outlook / Spark', variant: 'neutral' },
              { label: 'Receipt keywords', variant: 'code' },
            ],
          },
          {
            id: 'action',
            role: 'Action',
            title: 'Write to File',
            icon: <FolderDown className="h-3.5 w-3.5" />,
            tone: 'action',
            chips: [{ label: 'inbox/', variant: 'code' }],
          },
          {
            id: 'dest',
            role: 'Auto-Import',
            title: 'Desktop Vault',
            icon: <CheckCircle2 className="h-3.5 w-3.5" />,
            tone: 'dest',
            chips: [{ label: 'Deduped', variant: 'emerald' }],
          },
        ]}
      />
    );
  }

  if (todoistMode === 'notif') {
    return (
      <TriggerFlowDiagram
        platformLabel="MacroDroid · Notification Filter (.macro)"
        caption="MacroDroid email notification filter flow to Todoist"
        nodes={[
          {
            id: 'trigger',
            role: 'Trigger',
            title: 'Notification',
            icon: <Smartphone className="h-3.5 w-3.5" />,
            tone: 'trigger-android',
            chips: [
              { label: 'Gmail / Outlook / Spark', variant: 'neutral' },
              { label: 'No IMAP password', variant: 'neutral' },
            ],
          },
          {
            id: 'action',
            role: 'Action',
            title: 'HTTP Request',
            icon: <Globe className="h-3.5 w-3.5" />,
            tone: 'action',
            chips: [
              { label: 'POST', variant: 'code' },
              { label: 'Pre-filled', variant: 'blue' },
            ],
          },
          {
            id: 'dest',
            role: 'Auto-Import',
            title: 'Todoist Inbox',
            icon: <CheckCircle2 className="h-3.5 w-3.5" />,
            tone: 'dest',
            chips: [{ label: 'Deduped', variant: 'emerald' }],
          },
        ]}
      />
    );
  }

  return (
    <TriggerFlowDiagram
      platformLabel="MacroDroid · IMAP Full Body"
      caption="MacroDroid IMAP email flow to Todoist"
      nodes={[
        {
          id: 'trigger',
          role: 'Trigger',
          title: 'Email (IMAP)',
          icon: <Mail className="h-3.5 w-3.5" />,
          tone: 'trigger-android',
          chips: [
            { label: 'Subject: receipt', variant: 'code' },
            { label: 'Full body', variant: 'neutral' },
          ],
        },
        {
          id: 'action',
          role: 'Action',
          title: 'HTTP Request',
          icon: <Globe className="h-3.5 w-3.5" />,
          tone: 'action',
          chips: [
            { label: 'POST', variant: 'code' },
            { label: 'Bearer', variant: 'neutral' },
            { label: 'JSON', variant: 'blue' },
          ],
        },
        {
          id: 'dest',
          role: 'Auto-Import',
          title: 'Todoist Inbox',
          icon: <CheckCircle2 className="h-3.5 w-3.5" />,
          tone: 'dest',
          chips: [{ label: 'Deduped', variant: 'emerald' }],
        },
      ]}
    />
  );
}
