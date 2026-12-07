import { useState, useRef, type ChangeEvent } from 'react';
import { Wallet, Sparkles, Smartphone, Upload, ArrowRight, Plus, CheckCircle2, Info } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES, type Currency } from '@/lib/types';
import { formatCurrency } from '@/lib/currency-service';
import { evaluateMathExpression } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MathInput } from '@/components/ui/MathInput';

interface OnboardingDialogProps {
  open: boolean;
  onOpenSettingsIntegrations: () => void;
  onOpenGuide: () => void;
}

export function OnboardingDialog({ open, onOpenSettingsIntegrations, onOpenGuide }: OnboardingDialogProps) {
  const {
    baseCurrency, setBaseCurrency,
    setCurrencyMode,
    accounts, addAccount,
    addTransaction, addRecurringTransaction, addProject, addProjectItem,
    completeOnboarding, restoreFromBackup,
  } = useData();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [accountName, setAccountName] = useState('Main Checking');
  const [accountCurrency, setAccountCurrency] = useState<Currency>(baseCurrency);
  const [accountBalance, setAccountBalance] = useState('1000');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleCurrencyPick = (cur: Currency) => {
    setBaseCurrency(cur);
    setAccountCurrency(cur);
  };

  const handleNextFromStep1 = () => {
    setCurrencyMode('live');
    setStep(2);
  };

  const handleAddStarterAccount = () => {
    const balance = evaluateMathExpression(accountBalance);
    if (!accountName.trim() || isNaN(balance)) {
      toast.error('Please enter a valid account name and starting balance.');
      return;
    }
    addAccount({
      name: accountName.trim(),
      currency: accountCurrency,
      balance,
    });
    toast.success(`Added account "${accountName.trim()}"`);
    setAccountName('');
    setAccountBalance('0');
  };

  const handleLoadSampleData = () => {
    const cur = baseCurrency;
    const today = new Date();
    const ymd = (offsetDays: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() + offsetDays);
      return d.toISOString().split('T')[0];
    };

    addAccount({ name: 'Main Checking', currency: cur, balance: 3250 });
    addAccount({ name: 'Savings / Revolut', currency: cur === 'EUR' ? 'USD' : 'EUR', balance: 1400 });

    addTransaction({
      description: 'Monthly Salary',
      amount: 4200,
      currency: cur,
      type: 'revenue',
      date: ymd(-10),
      paid: true,
      category: 'Other',
      source: 'manual',
    });
    addTransaction({
      description: 'Supermarket Groceries',
      amount: 94.5,
      currency: cur,
      type: 'expense',
      date: ymd(-4),
      paid: true,
      category: 'Groceries',
      source: 'manual',
    });
    addTransaction({
      description: 'Train Pass',
      amount: 75,
      currency: cur,
      type: 'expense',
      date: ymd(-2),
      paid: true,
      category: 'Transport',
      source: 'manual',
    });
    addTransaction({
      description: 'Index ETF Contribution',
      amount: 400,
      currency: cur,
      type: 'investment',
      date: ymd(5),
      paid: false,
      category: 'Other',
      source: 'manual',
    });

    addRecurringTransaction({
      description: 'Salary',
      amount: 4200,
      currency: cur,
      type: 'revenue',
      frequency: 'monthly',
      startDate: ymd(15),
    });
    addRecurringTransaction({
      description: 'Rent',
      amount: 1450,
      currency: cur,
      type: 'expense',
      frequency: 'monthly',
      startDate: ymd(18),
      category: 'Housing',
    });

    const projId = addProject({ name: 'Summer Trip' });
    addProjectItem({
      projectId: projId,
      description: 'Flights & Hotel Budget',
      amount: 950,
      currency: cur,
      type: 'expense',
      paid: false,
      date: ymd(40),
      isEstimate: true,
    });

    toast.success('Sample data loaded! You can edit or clear it anytime in Settings.');
    setStep(3);
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await restoreFromBackup(text);
      toast.success('Backup restored');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid backup file');
    }
  };

  const handleClose = () => {
    setStep(1);
    completeOnboarding();
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) handleClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-start justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-primary" />
                Welcome to Budget Tracker
              </DialogTitle>
              <DialogDescription className="mt-1">
                Step {step} of 3 — All your financial data stays privately in this browser.
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 shrink-0 h-8 text-xs"
              onClick={onOpenGuide}
              title="Open full Guide & Phone Sync Info"
            >
              <Info className="h-3.5 w-3.5" />
              Guide & Phone Info
            </Button>
          </div>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="onboard-currency">Choose your main (base) currency</Label>
              <Select value={baseCurrency} onValueChange={(v) => handleCurrencyPick(v as Currency)}>
                <SelectTrigger id="onboard-currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map(c => (
                    <SelectItem key={c} value={c}>{c} — {CURRENCY_NAMES[c]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                You can still track accounts and transactions in any currency — totals and forecasts will convert into {baseCurrency} using live exchange rates.
              </p>
            </div>

            <div className="border-t pt-3 flex items-center justify-between text-xs text-muted-foreground">
              <span>Already have a backup file?</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreFile}
                className="hidden"
              />
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => fileInputRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> Restore Backup
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 py-2">
            <div className="space-y-3">
              <Label className="text-sm font-medium">Add your starting account(s)</Label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input
                  placeholder="Account name (e.g. Revolut)"
                  value={accountName}
                  onChange={e => setAccountName(e.target.value)}
                />
                <Select value={accountCurrency} onValueChange={(v) => setAccountCurrency(v as Currency)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_CURRENCIES.map(c => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <MathInput
                  value={accountBalance}
                  onValueChange={setAccountBalance}
                  placeholder="Balance"
                />
              </div>
              <Button type="button" variant="secondary" size="sm" className="w-full gap-1.5" onClick={handleAddStarterAccount}>
                <Plus className="h-3.5 w-3.5" /> Add Account
              </Button>
            </div>

            {accounts.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-border/60">
                <p className="text-xs font-medium text-muted-foreground">Added accounts ({accounts.length}):</p>
                <div className="flex flex-wrap gap-1.5">
                  {accounts.map(a => (
                    <span key={a.id} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs tabular-nums">
                      <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      {a.name} ({formatCurrency(a.balance, a.currency)})
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t pt-3 flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Want to explore with realistic numbers first?</span>
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={handleLoadSampleData}>
                <Sparkles className="h-3.5 w-3.5" /> Load Sample Data
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="divide-y divide-border/60 py-2 text-sm">
            <div className="pb-3 flex gap-3 items-start">
              <Smartphone className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-medium">Automatic Phone Sync (Android &amp; iOS)</p>
                <p className="text-xs text-muted-foreground">
                  Forward Google Wallet / bank notifications via <strong>MacroDroid (Android)</strong> or <strong>Apple Shortcuts (iOS)</strong> to Todoist, and Budget Tracker will import, categorize, and match them to your accounts.
                </p>
              </div>
            </div>
            <div className="pt-3 flex gap-3 items-start">
              <Upload className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-medium">Keep Backups Safe</p>
                <p className="text-xs text-muted-foreground">
                  Because data is stored locally in this browser, use <strong>Settings → Data &amp; Backup</strong> anytime to export a <code>.json</code> backup or CSV.
                </p>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="flex items-center justify-between sm:justify-between">
          {step === 1 && (
            <>
              <Button type="button" variant="ghost" onClick={handleClose}>
                Skip setup
              </Button>
              <Button type="button" onClick={handleNextFromStep1} className="gap-1.5">
                Next <ArrowRight className="h-4 w-4" />
              </Button>
            </>
          )}
          {step === 2 && (
            <>
              <Button type="button" variant="ghost" onClick={() => setStep(1)}>Back</Button>
              <Button type="button" onClick={() => setStep(3)} className="gap-1.5">
                {accounts.length > 0 ? 'Continue' : 'Skip for now'} <ArrowRight className="h-4 w-4" />
              </Button>
            </>
          )}
          {step === 3 && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  handleClose();
                  onOpenSettingsIntegrations();
                }}
              >
                Configure Phone Sync
              </Button>
              <Button type="button" onClick={handleClose}>
                Go to Dashboard
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
