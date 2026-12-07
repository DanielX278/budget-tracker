import { useState, useMemo } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useData } from '@/contexts/DataContext';
import {
  ICON_CATALOG,
  getCategoryBadgeStyles,
} from '@/lib/categories';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { CATEGORY_PALETTE } from '@/lib/analytics/chartColors';
import { Pipette } from 'lucide-react';

const EXTENDED_PALETTE = Array.from(new Set([
  ...CATEGORY_PALETTE,
  '#64748b',
]));
import { toast } from 'sonner';
import type { Category } from '@/lib/types';

interface CategoryManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultEditingCategory?: string;
}

interface CategoryIconPickerProps {
  value: string;
  onChange: (icon: string) => void;
  color?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function CategoryIconPicker({
  value,
  onChange,
  color,
  open,
  onOpenChange,
}: CategoryIconPickerProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ICON_CATALOG;

    return ICON_CATALOG.map(catGroup => {
      const matchingIcons = catGroup.icons.filter(
        icon => icon.toLowerCase().includes(q) || catGroup.group.toLowerCase().includes(q)
      );
      return {
        group: catGroup.group,
        icons: matchingIcons,
      };
    }).filter(group => group.icons.length > 0);
  }, [searchQuery]);

  const totalMatchingIcons = useMemo(() => {
    return filteredGroups.reduce((acc, g) => acc + g.icons.length, 0);
  }, [filteredGroups]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setSearchQuery('');
    }
    onOpenChange(nextOpen);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange} modal={true}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 px-2 text-xs gap-1.5 shrink-0">
          <CategoryIcon icon={value} className="h-3.5 w-3.5" style={{ color }} />
          <span className="max-w-[70px] truncate">{value}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-80 p-0 overflow-hidden shadow-lg border bg-popover"
        align="end"
        onWheel={e => e.stopPropagation()}
        onTouchMove={e => e.stopPropagation()}
      >
        <div className="p-2.5 pb-2 border-b border-border/60 bg-muted/20 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground px-0.5">
            <span>Select an icon</span>
            {searchQuery.trim() ? (
              <span className="text-[10px] font-normal text-muted-foreground">
                {totalMatchingIcons} found
              </span>
            ) : (
              <span className="text-[10px] font-normal text-muted-foreground">
                Current: {value}
              </span>
            )}
          </div>
          <div className="relative">
            <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Search icons (e.g. food, car)..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-7 pr-7 h-7 text-xs bg-background"
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer flex items-center justify-center p-0.5 rounded"
                title="Clear search"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div
          className="p-3 max-h-72 overflow-y-auto overscroll-contain space-y-3 focus:outline-none"
          tabIndex={0}
          onWheel={e => e.stopPropagation()}
          onTouchMove={e => e.stopPropagation()}
          style={{ scrollbarWidth: 'thin' }}
        >
          {filteredGroups.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No icons match "{searchQuery}"
            </div>
          ) : (
            filteredGroups.map(catGroup => (
              <div key={catGroup.group} className="space-y-1.5">
                <div className="text-[11px] font-medium text-muted-foreground/80">{catGroup.group}</div>
                <div className="grid grid-cols-6 gap-1">
                  {catGroup.icons.map(iconKey => {
                    const isSelected = value === iconKey;
                    return (
                      <button
                        key={iconKey}
                        type="button"
                        onClick={() => {
                          onChange(iconKey);
                          handleOpenChange(false);
                        }}
                        className={`p-1.5 rounded flex items-center justify-center transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-primary text-primary-foreground shadow-xs'
                            : 'hover:bg-muted text-foreground'
                        }`}
                        title={iconKey}
                      >
                        <CategoryIcon icon={iconKey} className="h-4 w-4" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function CategoryManagerDialog({
  open,
  onOpenChange,
}: CategoryManagerDialogProps) {
  const { categories, addCategory, updateCategory, deleteCategory, transactions, recurringTransactions } = useData();

  // Search filter
  const [search, setSearch] = useState('');

  // Add category state
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(CATEGORY_PALETTE[0]);
  const [newIcon, setNewIcon] = useState('Tag');
  const [iconPickerOpen, setIconPickerOpen] = useState(false);

  // Edit category state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(CATEGORY_PALETTE[0]);
  const [editIcon, setEditIcon] = useState('Tag');
  const [editIconPickerOpen, setEditIconPickerOpen] = useState(false);

  // Delete confirmation state
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);

  // Dynamic palettes (ensure selected/custom color is present)
  const addPalette = useMemo(() => {
    const norm = (newColor || '').toLowerCase();
    const exists = EXTENDED_PALETTE.some(c => c.toLowerCase() === norm);
    return exists || !newColor ? EXTENDED_PALETTE : [newColor, ...EXTENDED_PALETTE];
  }, [newColor]);

  const editPalette = useMemo(() => {
    const norm = (editColor || '').toLowerCase();
    const exists = EXTENDED_PALETTE.some(c => c.toLowerCase() === norm);
    return exists || !editColor ? EXTENDED_PALETTE : [editColor, ...EXTENDED_PALETTE];
  }, [editColor]);

  // Category usage count map
  const usageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    categories.forEach(c => {
      if (c && c.name) counts.set(c.name.toLowerCase(), 0);
    });

    transactions.forEach(t => {
      if (t && t.category) {
        const lower = t.category.toLowerCase();
        counts.set(lower, (counts.get(lower) || 0) + 1);
      }
    });

    recurringTransactions.forEach(rt => {
      if (rt && rt.category) {
        const lower = rt.category.toLowerCase();
        counts.set(lower, (counts.get(lower) || 0) + 1);
      }
    });

    return counts;
  }, [categories, transactions, recurringTransactions]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(c => c && (c.name || '').toLowerCase().includes(q));
  }, [categories, search]);

  const startEditing = (cat: Category) => {
    setEditingId(cat.id);
    setEditName(cat.name || '');
    setEditColor(cat.color || CATEGORY_PALETTE[0]);
    setEditIcon(cat.icon || 'Tag');
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditName('');
    setEditColor(CATEGORY_PALETTE[0]);
    setEditIcon('Tag');
  };

  const handleSaveEdit = (id: string) => {
    const trimmed = editName.trim();
    if (!trimmed) {
      toast.error('Category name cannot be empty');
      return;
    }

    const catBeingEdited = categories.find(c => c.id === id);
    const isNameChanging = catBeingEdited && catBeingEdited.name.trim().toLowerCase() !== trimmed.toLowerCase();

    if (isNameChanging) {
      const duplicate = categories.find(
        c => c.id !== id && (c.name || '').trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) {
        toast.error(`A category named "${trimmed}" already exists`);
        return;
      }
    }

    updateCategory(id, {
      name: trimmed,
      color: editColor || '#64748b',
      icon: editIcon || 'Tag',
    });

    toast.success(`Category "${trimmed}" updated`);
    cancelEditing();
  };

  const handleAddCategory = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      toast.error('Category name cannot be empty');
      return;
    }

    const duplicate = categories.find(
      c => (c.name || '').toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      toast.error(`A category named "${trimmed}" already exists`);
      return;
    }

    addCategory({
      name: trimmed,
      color: newColor || CATEGORY_PALETTE[0],
      icon: newIcon || 'Tag',
    });

    toast.success(`Category "${trimmed}" created`);
    setNewName('');
    setNewColor(CATEGORY_PALETTE[Math.floor(Math.random() * CATEGORY_PALETTE.length)]);
    setNewIcon('Tag');
    setIsAdding(false);
  };

  const handleDeleteConfirm = () => {
    if (!deletingCategory) return;
    const catName = deletingCategory.name;
    deleteCategory(deletingCategory.id);
    toast.success(`Category "${catName}" deleted`);
    setDeletingCategory(null);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-xl max-h-[85vh] flex flex-col p-6 overflow-hidden">
          <DialogHeader className="pb-2 border-b border-border/60">
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
              <span>Manage Categories</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Customize category names, colors, and icons across transactions and analytics.
            </DialogDescription>
          </DialogHeader>

          {/* Top Actions: Search and New Category Button */}
          <div className="flex items-center gap-2 pt-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search categories..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>
            {!isAdding && (
              <Button
                size="sm"
                className="h-8 text-xs gap-1.5 shrink-0"
                onClick={() => {
                  setIsAdding(true);
                  setNewName(search.trim());
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Category</span>
              </Button>
            )}
          </div>

          {/* Add Category Section */}
          {isAdding && (
            <div className="p-3 bg-muted/30 border border-border/70 rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Plus className="h-3.5 w-3.5 text-primary" />
                  Add New Category
                </span>
                {/* Live Preview */}
                <Badge
                  variant="outline"
                  className="py-0.5 px-2 text-xs font-normal inline-flex items-center gap-1.5 bg-transparent"
                  style={getCategoryBadgeStyles(newColor || CATEGORY_PALETTE[0])}
                >
                  <CategoryIcon icon={newIcon} className="h-3 w-3 shrink-0" style={{ color: newColor }} />
                  <span style={{ color: newColor }}>{newName.trim() || 'Preview'}</span>
                </Badge>
              </div>

              <div className="flex items-center gap-2">
                <Input
                  placeholder="Category name (e.g. Subscriptions, Gifts)..."
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  className="h-8 text-xs flex-1"
                  autoFocus
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleAddCategory();
                    if (e.key === 'Escape') setIsAdding(false);
                  }}
                />
                {/* Icon Picker Popover */}
                <CategoryIconPicker
                  value={newIcon}
                  onChange={setNewIcon}
                  color={newColor}
                  open={iconPickerOpen}
                  onOpenChange={setIconPickerOpen}
                />
              </div>

              {/* Color Swatches */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-muted-foreground">Color:</span>
                <div className="flex flex-wrap gap-1.5 items-center">
                  {addPalette.map(col => {
                    const isSelected = (newColor || '').toLowerCase() === (col || '').toLowerCase();
                    return (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setNewColor(col)}
                        style={{ backgroundColor: col }}
                        className={`h-6 w-6 rounded-full cursor-pointer transition-all flex items-center justify-center shrink-0 ${
                          isSelected ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background scale-110 shadow-sm' : 'hover:scale-110 opacity-90 hover:opacity-100'
                        }`}
                        title={col}
                      >
                        {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white shadow-xs" />}
                      </button>
                    );
                  })}
                  <label
                    className="h-6 w-6 rounded-full border border-dashed border-border/80 hover:border-foreground/60 cursor-pointer flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0"
                    title="Pick custom color"
                  >
                    <Pipette className="h-3 w-3" />
                    <input
                      type="color"
                      value={newColor || '#3b82f6'}
                      onChange={e => setNewColor(e.target.value)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setIsAdding(false)}>
                  Cancel
                </Button>
                <Button size="sm" className="h-7 text-xs" onClick={handleAddCategory}>
                  Create Category
                </Button>
              </div>
            </div>
          )}

          {/* Categories List */}
          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 py-1 min-h-[220px]">
            {filteredCategories.length === 0 ? (
              <div className="text-center py-10 text-xs text-muted-foreground">
                No categories matching "{search}"
              </div>
            ) : (
              filteredCategories.map(cat => {
                const isEditing = editingId === cat.id;
                const usage = usageCounts.get((cat.name || '').toLowerCase()) || 0;
                const badgeStyles = getCategoryBadgeStyles(cat.color || '#64748b');

                if (isEditing) {
                  return (
                    <div
                      key={cat.id}
                      className="p-3 bg-muted/40 border border-border/80 rounded-lg space-y-3 transition-all"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted-foreground">Editing category</span>
                        <Badge
                          variant="outline"
                          className="py-0.5 px-2 text-xs font-normal inline-flex items-center gap-1.5 bg-transparent"
                          style={getCategoryBadgeStyles(editColor || '#64748b')}
                        >
                          <CategoryIcon icon={editIcon} className="h-3 w-3 shrink-0" style={{ color: editColor }} />
                          <span style={{ color: editColor }}>{editName.trim() || 'Preview'}</span>
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2">
                        <Input
                          value={editName}
                          onChange={e => setEditName(e.target.value)}
                          className="h-8 text-xs flex-1"
                          autoFocus
                          onKeyDown={e => {
                            if (e.key === 'Enter') handleSaveEdit(cat.id);
                            if (e.key === 'Escape') cancelEditing();
                          }}
                        />
                        {/* Edit Icon Picker Popover */}
                        <CategoryIconPicker
                          value={editIcon}
                          onChange={setEditIcon}
                          color={editColor}
                          open={editIconPickerOpen}
                          onOpenChange={setEditIconPickerOpen}
                        />
                      </div>

                      {/* Color Swatches */}
                      <div className="space-y-1.5">
                        <span className="text-[11px] text-muted-foreground">Color:</span>
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {editPalette.map(col => {
                            const isSelected = (editColor || '').toLowerCase() === (col || '').toLowerCase();
                            return (
                              <button
                                key={col}
                                type="button"
                                onClick={() => setEditColor(col)}
                                style={{ backgroundColor: col }}
                                className={`h-6 w-6 rounded-full cursor-pointer transition-all flex items-center justify-center shrink-0 ${
                                  isSelected ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background scale-110 shadow-sm' : 'hover:scale-110 opacity-90 hover:opacity-100'
                                }`}
                                title={col}
                              >
                                {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white shadow-xs" />}
                              </button>
                            );
                          })}
                          <label
                            className="h-6 w-6 rounded-full border border-dashed border-border/80 hover:border-foreground/60 cursor-pointer flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0"
                            title="Pick custom color"
                          >
                            <Pipette className="h-3 w-3" />
                            <input
                              type="color"
                              value={editColor || '#3b82f6'}
                              onChange={e => setEditColor(e.target.value)}
                              className="sr-only"
                            />
                          </label>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={cancelEditing}>
                          Cancel
                        </Button>
                        <Button size="sm" className="h-7 text-xs" onClick={() => handleSaveEdit(cat.id)}>
                          Save Changes
                        </Button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between p-2 rounded-md hover:bg-muted/40 transition-colors border border-transparent hover:border-border/40 group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Badge
                        variant="outline"
                        className="py-0.5 px-2 text-xs font-normal inline-flex items-center gap-1.5 shrink-0 bg-transparent"
                        style={{
                          borderColor: badgeStyles.borderColor,
                        }}
                      >
                        <CategoryIcon
                          icon={cat.icon}
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: badgeStyles.iconColor }}
                        />
                        <span style={{ color: badgeStyles.iconColor }}>{cat.name}</span>
                      </Badge>
                      <span className="text-[11px] text-muted-foreground truncate">
                        {usage} transaction{usage === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-foreground"
                        onClick={() => startEditing(cat)}
                        title="Edit category"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        onClick={() => setDeletingCategory(cat)}
                        title="Delete category"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deletingCategory} onOpenChange={open => !open && setDeletingCategory(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Delete Category "{deletingCategory?.name}"?
            </DialogTitle>
            <DialogDescription className="text-sm pt-2">
              {deletingCategory && (usageCounts.get((deletingCategory.name || '').toLowerCase()) || 0) > 0 ? (
                <span>
                  <strong>{usageCounts.get((deletingCategory.name || '').toLowerCase())}</strong> transaction(s) currently use
                  this category. Deleting it will clear the category from those transactions.
                </span>
              ) : (
                <span>Are you sure you want to delete this category?</span>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setDeletingCategory(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteConfirm}>
              Delete Category
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
