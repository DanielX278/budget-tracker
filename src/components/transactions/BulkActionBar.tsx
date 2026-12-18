import { useState, useMemo } from 'react';
import { Tag, FolderOpen, Landmark, ChevronDown, CheckCircle2, Circle, Trash2, X } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { getCategoryMeta } from '@/lib/categories';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import type { Project, Account, ProjectItem } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { ProjectPickerList } from './ProjectPickerList';

interface BulkActionBarProps {
  selectedCount: number;
  existingCategories: string[];
  projects: Project[];
  projectItems?: ProjectItem[];
  accounts?: Account[];
  onApplyCategory: (category: string | undefined) => void;
  onApplyProject: (projectId: string | undefined, estimateBudgetId?: string | undefined) => void;
  onApplyAccount?: (accountId: string | undefined) => void;
  onCreateProject?: (name: string) => string | void;
  onApplyPaid: (paid: boolean) => void;
  onDeleteSelected: () => void;
  onClearSelection: () => void;
}

export function BulkActionBar({
  selectedCount,
  existingCategories,
  projects,
  projectItems = [],
  accounts = [],
  onApplyCategory,
  onApplyProject,
  onApplyAccount,
  onCreateProject,
  onApplyPaid,
  onDeleteSelected,
  onClearSelection,
}: BulkActionBarProps) {
  const [categoryOpen, setCategoryOpen] = useState(false);
  const { categories } = useData();
  const [categorySearch, setCategorySearch] = useState('');

  const [projectOpen, setProjectOpen] = useState(false);

  const [accountOpen, setAccountOpen] = useState(false);
  const [accountSearch, setAccountSearch] = useState('');

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const filteredAccounts = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(a => a.name.toLowerCase().includes(q) || a.currency.toLowerCase().includes(q));
  }, [accounts, accountSearch]);

  // Category search & list
  const allCategories = useMemo(() => {
    const set = new Set<string>();
    categories.forEach(c => {
      if (c.name && c.name.trim()) set.add(c.name.trim());
    });
    existingCategories.forEach(c => {
      if (c && c.trim()) set.add(c.trim());
    });
    return Array.from(set);
  }, [categories, existingCategories]);

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return allCategories;
    return allCategories.filter(c => c.toLowerCase().includes(q));
  }, [allCategories, categorySearch]);

  const hasExactCategoryMatch = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    return allCategories.some(c => c.toLowerCase() === q);
  }, [allCategories, categorySearch]);

  if (selectedCount === 0) return null;

  return (
    <>
      <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 animate-in fade-in slide-in-from-bottom-5 duration-200 max-w-[calc(100vw-2rem)]">
        <div className="flex flex-nowrap items-center gap-1.5 px-2.5 py-1.5 bg-white/95 backdrop-blur-md ring-1 ring-black/[0.07] shadow-[0_14px_38px_-12px_rgba(22,24,29,0.16)] rounded-full overflow-x-auto whitespace-nowrap">
          {/* Clear Selection */}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-full text-muted-foreground hover:text-foreground shrink-0"
            onClick={onClearSelection}
            title="Clear selection (Esc)"
          >
            <X className="h-3.5 w-3.5" />
          </Button>

          <Badge className="bg-[#16181D] text-white font-semibold text-xs px-3 py-1 shrink-0 select-none tabular-nums rounded-full border-0">
            {selectedCount} selected
          </Badge>

          <div className="h-4 w-px bg-[#E4E2DC] shrink-0" />

          {/* Bulk Category Popover */}
          <Popover
            open={categoryOpen}
            onOpenChange={open => {
              setCategoryOpen(open);
              if (!open) setCategorySearch('');
            }}
          >
            <PopoverTrigger asChild>
              <Button variant="secondary" size="sm" className="h-8 text-xs font-medium gap-1.5 shrink-0">
                <Tag className="h-3.5 w-3.5 opacity-75" />
                <span>Category</span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-60 p-2 rounded-2xl" align="center" side="top">
              <div className="space-y-2">
                <div className="px-1 py-0.5 text-xs font-medium text-muted-foreground">
                  Apply category to {selectedCount} items
                </div>
                <Input
                  placeholder="Search or create category..."
                  value={categorySearch}
                  onChange={e => setCategorySearch(e.target.value)}
                  className="h-8 text-xs"
                  autoFocus
                />

                <button
                  type="button"
                  onClick={() => {
                    onApplyCategory(undefined);
                    setCategoryOpen(false);
                    setCategorySearch('');
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10 rounded cursor-pointer transition-colors font-medium text-left"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear category
                </button>

                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  {categorySearch.trim() && !hasExactCategoryMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        onApplyCategory(categorySearch.trim());
                        setCategoryOpen(false);
                        setCategorySearch('');
                      }}
                      className="w-full flex items-center justify-between px-2 py-1.5 text-xs text-primary hover:bg-primary/10 rounded cursor-pointer transition-colors font-medium text-left"
                    >
                      <span>+ Create "{categorySearch.trim()}"</span>
                    </button>
                  )}

                  {filteredCategories.map(cat => {
                    const catMeta = getCategoryMeta(cat, categories);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          onApplyCategory(cat);
                          setCategoryOpen(false);
                          setCategorySearch('');
                        }}
                        className="w-full flex items-center gap-2 px-2 py-1.5 text-xs rounded cursor-pointer transition-colors hover:bg-muted text-foreground text-left"
                      >
                        <CategoryIcon icon={catMeta.icon} className="h-3.5 w-3.5 shrink-0" style={{ color: catMeta.color }} />
                        <span className="truncate">{cat}</span>
                      </button>
                    );
                  })}

                  {filteredCategories.length === 0 && !categorySearch.trim() && (
                    <p className="text-xs text-muted-foreground p-2 text-center">No categories found</p>
                  )}
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {/* Bulk Project Popover */}
          <Popover open={projectOpen} onOpenChange={setProjectOpen}>
            <PopoverTrigger asChild>
              <Button variant="secondary" size="sm" className="h-8 text-xs font-medium gap-1.5 shrink-0">
                <FolderOpen className="h-3.5 w-3.5 opacity-75" />
                <span>Project</span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-2 rounded-2xl" align="center" side="top">
              <ProjectPickerList
                projects={projects}
                projectItems={projectItems}
                allowEstimates
                showRemove
                removeLabel="Remove project link"
                headerNotice={
                  <div className="px-1 py-0.5 text-xs font-medium text-muted-foreground">
                    Attach to project / estimate ({selectedCount} items)
                  </div>
                }
                onSelectProject={(proj) => {
                  onApplyProject(proj.id, undefined);
                  setProjectOpen(false);
                }}
                onSelectEstimate={(proj, est) => {
                  onApplyProject(proj.id, est.id);
                  setProjectOpen(false);
                }}
                onRemove={() => {
                  onApplyProject(undefined, undefined);
                  setProjectOpen(false);
                }}
                onCreateProject={
                  onCreateProject
                    ? (name) => {
                        const newId = onCreateProject(name);
                        if (typeof newId === 'string' && newId) {
                          onApplyProject(newId, undefined);
                        }
                        setProjectOpen(false);
                      }
                    : undefined
                }
              />
            </PopoverContent>
          </Popover>

          {/* Bulk Account Popover */}
          {onApplyAccount && (
            <Popover
              open={accountOpen}
              onOpenChange={open => {
                setAccountOpen(open);
                if (!open) setAccountSearch('');
              }}
            >
              <PopoverTrigger asChild>
                <Button variant="secondary" size="sm" className="h-8 text-xs font-medium gap-1.5 shrink-0">
                  <Landmark className="h-3.5 w-3.5 opacity-75" />
                  <span>Account</span>
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-60 p-2 rounded-2xl" align="center" side="top">
                <div className="space-y-2">
                  <div className="px-1 py-0.5 text-xs font-medium text-muted-foreground">
                    Assign account ({selectedCount} items)
                  </div>
                  {accounts.length > 3 && (
                    <Input
                      placeholder="Search account..."
                      value={accountSearch}
                      onChange={e => setAccountSearch(e.target.value)}
                      className="h-8 text-xs"
                      autoFocus
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onApplyAccount(undefined);
                      setAccountOpen(false);
                      setAccountSearch('');
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10 rounded cursor-pointer transition-colors font-medium text-left"
                  >
                    <X className="h-3.5 w-3.5" />
                    Remove account link
                  </button>

                  <div className="max-h-48 overflow-y-auto space-y-0.5">
                    {filteredAccounts.map(acc => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          onApplyAccount(acc.id);
                          setAccountOpen(false);
                          setAccountSearch('');
                        }}
                        className="w-full flex items-center justify-between px-2 py-1.5 text-xs rounded cursor-pointer transition-colors hover:bg-muted text-foreground text-left"
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <Landmark className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="truncate">{acc.name}</span>
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground shrink-0">{acc.currency}</span>
                      </button>
                    ))}

                    {filteredAccounts.length === 0 && (
                      <p className="text-xs text-muted-foreground p-2 text-center">
                        {accounts.length === 0 ? 'No accounts configured' : 'No accounts found'}
                      </p>
                    )}
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          )}

          <div className="h-4 w-px bg-[#E4E2DC] shrink-0" />

          {/* Mark Paid / Unpaid Quick Actions */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs font-medium gap-1.5 shrink-0 text-foreground/80 hover:text-foreground"
            onClick={() => onApplyPaid(true)}
            title="Mark selected as paid"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
            <span>Mark Paid</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs font-medium gap-1.5 shrink-0 text-foreground/80 hover:text-foreground"
            onClick={() => onApplyPaid(false)}
            title="Mark selected as unpaid"
          >
            <Circle className="h-3.5 w-3.5 text-muted-foreground" />
            <span>Mark Unpaid</span>
          </Button>

          <div className="h-4 w-px bg-[#E4E2DC] shrink-0" />

          {/* Delete Action */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs font-medium text-rose-700 hover:bg-[#FFEBEF] hover:text-rose-800 gap-1.5 shrink-0"
            onClick={() => setConfirmDeleteOpen(true)}
            title="Delete selected transactions"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </Button>
        </div>
      </div>

      {/* Confirmation Dialog for Batch Delete */}
      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {selectedCount} Transactions</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm">
            Are you sure you want to permanently delete these <strong>{selectedCount}</strong> transactions? This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmDeleteOpen(false);
                onDeleteSelected();
              }}
            >
              Delete {selectedCount} Transactions
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
