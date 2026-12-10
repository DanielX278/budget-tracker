import { useState, useRef, useEffect } from 'react';
import { Mail, Upload, ScanLine, Image as ImageIcon, X } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { autoImportLocalReceipt, autoImportReceiptImage } from '@/lib/receiptAutoImport';
import { compressReceiptImage } from '@/lib/mobileOutbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface ReceiptImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ReceiptImportDialog({ open, onOpenChange }: ReceiptImportDialogProps) {
  const {
    addTransaction, accounts, updateAccount, categories, recurringTransactions,
    transactions, projects, projectItems, projectCategoriesEnabled, baseCurrency,
  } = useData();
  const [rawText, setRawText] = useState('');
  const [imagePreview, setImagePreview] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (file: File) => {
    if (file.type.startsWith('image/')) {
      const { base64, mimeType } = await compressReceiptImage(file);
      setImagePreview({ base64, mimeType, name: file.name || 'Pasted receipt image' });
      return;
    }
    const text = await file.text();
    setImagePreview(null);
    setRawText(text);
  };

  // Support Cmd+V / Ctrl+V pasting screenshots directly into the dialog
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleFile(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open]);

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await handleFile(file);
    }
  };

  const handleImport = async () => {
    if ((!rawText.trim() && !imagePreview) || importing) return;
    setImporting(true);
    try {
      const sharedOpts = {
        addTransaction,
        accounts,
        updateAccount,
        categoryNames: categories.map(c => c.name),
        defaultCurrency: baseCurrency,
        recurringTransactions,
        transactions,
        projects,
        projectItems,
        useProjectCategories: projectCategoriesEnabled,
      };

      const result = imagePreview
        ? await autoImportReceiptImage(imagePreview.base64, imagePreview.mimeType, {
            ...sharedOpts,
            noteText: rawText.trim() || undefined,
            source: 'email',
          })
        : await autoImportLocalReceipt(rawText, sharedOpts);

      if (result) {
        setRawText('');
        setImagePreview(null);
        onOpenChange(false);
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" />
            Import Receipt or Screenshot
          </DialogTitle>
          <DialogDescription>
            Drop a receipt photo, paste a screenshot (<code>⌘V</code>), drop an <code>.eml</code> file, or paste email text.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => void handleDrop(e)}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
              isDragging
                ? 'border-sky-500 bg-sky-50/80'
                : 'border-border/80 bg-card/70 hover:border-foreground/25 hover:bg-card'
            }`}
          >
            {imagePreview ? (
              <div className="relative inline-flex flex-col items-center gap-2">
                <img
                  src={`data:${imagePreview.mimeType};base64,${imagePreview.base64}`}
                  alt="Receipt preview"
                  className="max-h-40 rounded-md border object-contain"
                />
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <ImageIcon className="h-3.5 w-3.5 text-primary" />
                  <span className="truncate max-w-[240px]">{imagePreview.name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setImagePreview(null);
                    }}
                    className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                    aria-label="Remove image"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <>
                <Upload className="h-5 w-5 mx-auto mb-1.5 text-muted-foreground" />
                <p className="text-xs font-medium">
                  Drop a receipt photo, screenshot, or <code>.eml</code> file here — or press <code>⌘V</code>
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Text &amp; <code>.eml</code> parse locally; images use Gemini Vision with automatic offline OCR fallback
                </p>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.eml,.txt,.html,message/rfc822,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = '';
              }}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="receipt-raw-text" className="text-xs">
              {imagePreview ? 'Optional note (e.g. account or context)' : 'Or paste the email / receipt text'}
            </Label>
            <Textarea
              id="receipt-raw-text"
              rows={imagePreview ? 2 : 7}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={
                imagePreview
                  ? 'Optional note: e.g. Paid in Cash'
                  : 'From: Uber Receipts <noreply@uber.com>\nSubject: Your Thursday evening trip with Uber\n\nTotal: €14.50'
              }
              className="text-xs font-mono"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={importing}>
            Cancel
          </Button>
          <Button
            onClick={() => void handleImport()}
            disabled={(!rawText.trim() && !imagePreview) || importing}
            className="gap-1.5"
          >
            <ScanLine className="h-4 w-4" />
            {importing ? 'Parsing…' : imagePreview ? 'Parse Photo & Add' : 'Parse & Add Expense'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
