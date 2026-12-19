import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export interface RecentTxViewConfig {
  showSubtitle: boolean;
  showDate: boolean;
  showType: boolean;
  showRecurring: boolean;
  showProject: boolean;
  showAccount: boolean;
  showOldName: boolean;
}

export const DEFAULT_RECENT_TX_VIEW: RecentTxViewConfig = {
  showSubtitle: true,
  showDate: true,
  showType: false,
  showRecurring: true,
  showProject: true,
  showAccount: false,
  showOldName: true,
};

const PRESETS: Record<'compact' | 'standard' | 'detailed', RecentTxViewConfig> = {
  compact: {
    showSubtitle: false,
    showDate: true,
    showType: false,
    showRecurring: true,
    showProject: true,
    showAccount: false,
    showOldName: true,
  },
  standard: {
    showSubtitle: true,
    showDate: true,
    showType: false,
    showRecurring: true,
    showProject: true,
    showAccount: false,
    showOldName: true,
  },
  detailed: {
    showSubtitle: true,
    showDate: true,
    showType: true,
    showRecurring: true,
    showProject: true,
    showAccount: true,
    showOldName: true,
  },
};

const STORAGE_KEY = 'budgetTracker_recentTxView';

export function loadRecentTxViewConfig(): RecentTxViewConfig {
  if (typeof localStorage === 'undefined') return DEFAULT_RECENT_TX_VIEW;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_RECENT_TX_VIEW;
    const parsed = JSON.parse(raw) as Partial<RecentTxViewConfig>;
    return {
      showSubtitle: typeof parsed.showSubtitle === 'boolean' ? parsed.showSubtitle : DEFAULT_RECENT_TX_VIEW.showSubtitle,
      showDate: typeof parsed.showDate === 'boolean' ? parsed.showDate : DEFAULT_RECENT_TX_VIEW.showDate,
      showType: typeof parsed.showType === 'boolean' ? parsed.showType : DEFAULT_RECENT_TX_VIEW.showType,
      showRecurring: typeof parsed.showRecurring === 'boolean' ? parsed.showRecurring : DEFAULT_RECENT_TX_VIEW.showRecurring,
      showProject: typeof parsed.showProject === 'boolean' ? parsed.showProject : DEFAULT_RECENT_TX_VIEW.showProject,
      showAccount: typeof parsed.showAccount === 'boolean' ? parsed.showAccount : DEFAULT_RECENT_TX_VIEW.showAccount,
      showOldName: typeof parsed.showOldName === 'boolean' ? parsed.showOldName : DEFAULT_RECENT_TX_VIEW.showOldName,
    };
  } catch {
    return DEFAULT_RECENT_TX_VIEW;
  }
}

export function saveRecentTxViewConfig(config: RecentTxViewConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

function getActivePreset(config: RecentTxViewConfig): 'compact' | 'standard' | 'detailed' | 'custom' {
  if (!config.showSubtitle) return 'compact';
  for (const key of ['standard', 'detailed'] as const) {
    const p = PRESETS[key];
    if (
      config.showDate === p.showDate &&
      config.showType === p.showType &&
      config.showRecurring === p.showRecurring &&
      config.showProject === p.showProject &&
      config.showAccount === p.showAccount &&
      config.showOldName === p.showOldName
    ) {
      return key;
    }
  }
  return 'custom';
}

const ELEMENT_TOGGLES: Array<{
  key: keyof Omit<RecentTxViewConfig, 'showSubtitle'>;
  label: string;
  hint: string;
}> = [
  { key: 'showDate', label: 'Date', hint: 'Transaction date' },
  { key: 'showType', label: 'Type', hint: 'Expense, revenue, or investment' },
  { key: 'showRecurring', label: 'Recurring symbol', hint: 'Icon when linked to a schedule' },
  { key: 'showProject', label: 'Project', hint: 'Assigned project & estimate' },
  { key: 'showAccount', label: 'Account', hint: 'Account used for the transaction' },
  { key: 'showOldName', label: 'Old name', hint: 'Original name if renamed' },
];

interface RecentTransactionsSettingsProps {
  config: RecentTxViewConfig;
  onChange: (next: RecentTxViewConfig) => void;
  className?: string;
}

export function RecentTransactionsSettings({ config, onChange, className }: RecentTransactionsSettingsProps) {
  const [open, setOpen] = useState(false);
  const activePreset = getActivePreset(config);

  const handlePresetChange = (preset: 'compact' | 'standard' | 'detailed') => {
    if (preset === 'compact') {
      onChange({ ...config, showSubtitle: false });
      return;
    }
    onChange(PRESETS[preset]);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Recent Transactions view settings"
          title="Customize Recent Transactions view"
          className={cn(
            'inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-white data-[state=open]:bg-white data-[state=open]:text-foreground transition-[opacity,background-color,color] duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
            className,
          )}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 rounded-2xl p-4 space-y-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-foreground">View</p>
          <SegmentedControl
            ariaLabel="Recent Transactions view preset"
            size="xs"
            fullWidth
            value={activePreset}
            onValueChange={(val) => {
              if (val === 'compact' || val === 'standard' || val === 'detailed') {
                handlePresetChange(val);
              }
            }}
            options={[
              { value: 'compact', label: 'Compact' },
              { value: 'standard', label: 'Standard' },
              { value: 'detailed', label: 'Detailed' },
            ]}
          />
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-border/60">
          <div className="min-w-0">
            <Label
              htmlFor="recent-tx-show-subtitle"
              className="text-xs font-semibold text-foreground cursor-pointer block"
            >
              Show subtitle
            </Label>
            <p className="text-xs text-muted-foreground">
              Metadata line under the title
            </p>
          </div>
          <Switch
            id="recent-tx-show-subtitle"
            size="sm"
            checked={config.showSubtitle}
            onCheckedChange={(checked) => onChange({ ...config, showSubtitle: checked })}
            className="shrink-0"
          />
        </div>

        <div
          className={cn(
            'space-y-1.5 pt-3 border-t border-border/60 transition-opacity duration-150',
            !config.showSubtitle && 'opacity-45 pointer-events-none',
          )}
        >
          <p className="text-xs font-semibold text-foreground">Subtitle elements</p>
          <div className="divide-y divide-border/45">
            {ELEMENT_TOGGLES.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 py-2 first:pt-1 last:pb-0"
              >
                <div className="min-w-0">
                  <Label
                    htmlFor={`recent-tx-${item.key}`}
                    className="text-xs font-medium text-foreground cursor-pointer block truncate"
                  >
                    {item.label}
                  </Label>
                  <p className="text-xs text-muted-foreground truncate">{item.hint}</p>
                </div>
                <Switch
                  id={`recent-tx-${item.key}`}
                  size="sm"
                  disabled={!config.showSubtitle}
                  checked={config[item.key]}
                  onCheckedChange={(checked) => onChange({ ...config, [item.key]: checked })}
                  className="shrink-0"
                />
              </div>
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
