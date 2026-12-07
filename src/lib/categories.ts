import {
  ShoppingCart,
  Utensils,
  Coffee,
  Wine,
  Apple,
  Car,
  Plane,
  Train,
  Fuel,
  Bus,
  Bike,
  Film,
  Tv,
  Gamepad2,
  Music,
  Ticket,
  Book,
  ShoppingBag,
  Tag,
  Package,
  Shirt,
  Gift,
  Home,
  Building,
  Key,
  Wrench,
  Flame,
  Droplet,
  Zap,
  Wifi,
  Phone,
  HeartPulse,
  Activity,
  Pill,
  Dumbbell,
  Smile,
  Briefcase,
  GraduationCap,
  DollarSign,
  CreditCard,
  PiggyBank,
  Coins,
  Receipt,
  Sparkles,
  Layers,
  Folder,
  HelpCircle,
  Baby,
  Dog,
  Cat,
  type LucideIcon,
} from 'lucide-react';
import type { Category } from '@/lib/types';
import { colorForCategory } from '@/lib/analytics/chartColors';

export const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  ShoppingCart,
  Utensils,
  Coffee,
  Wine,
  Apple,
  Car,
  Plane,
  Train,
  Fuel,
  Bus,
  Bike,
  Film,
  Tv,
  Gamepad2,
  Music,
  Ticket,
  Book,
  ShoppingBag,
  Tag,
  Package,
  Shirt,
  Gift,
  Home,
  Building,
  Key,
  Wrench,
  Flame,
  Droplet,
  Zap,
  Wifi,
  Phone,
  HeartPulse,
  Activity,
  Pill,
  Dumbbell,
  Smile,
  Briefcase,
  GraduationCap,
  DollarSign,
  CreditCard,
  PiggyBank,
  Coins,
  Receipt,
  Sparkles,
  Layers,
  Folder,
  HelpCircle,
  Baby,
  Dog,
  Cat,
};

export const ICON_CATALOG = [
  {
    group: 'Food & Dining',
    icons: ['ShoppingCart', 'Utensils', 'Coffee', 'Wine', 'Apple'],
  },
  {
    group: 'Transportation',
    icons: ['Car', 'Fuel', 'Train', 'Plane', 'Bus', 'Bike'],
  },
  {
    group: 'Home & Utilities',
    icons: ['Home', 'Building', 'Key', 'Wrench', 'Zap', 'Flame', 'Droplet', 'Wifi', 'Phone'],
  },
  {
    group: 'Shopping & Goods',
    icons: ['ShoppingBag', 'Tag', 'Package', 'Shirt', 'Gift'],
  },
  {
    group: 'Leisure & Entertainment',
    icons: ['Film', 'Tv', 'Gamepad2', 'Music', 'Ticket', 'Book'],
  },
  {
    group: 'Health & Wellness',
    icons: ['HeartPulse', 'Activity', 'Pill', 'Dumbbell', 'Smile'],
  },
  {
    group: 'Finance & Work',
    icons: ['Briefcase', 'GraduationCap', 'DollarSign', 'CreditCard', 'PiggyBank', 'Coins', 'Receipt'],
  },
  {
    group: 'Family & Misc',
    icons: ['Baby', 'Dog', 'Cat', 'Sparkles', 'Layers', 'Folder', 'HelpCircle'],
  },
];

export const ALL_ICON_NAMES = Object.keys(CATEGORY_ICON_MAP);

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-groceries', name: 'Groceries', color: '#10b981', icon: 'ShoppingCart' },
  { id: 'cat-dining', name: 'Dining', color: '#f59e0b', icon: 'Utensils' },
  { id: 'cat-transport', name: 'Transport', color: '#3b82f6', icon: 'Car' },
  { id: 'cat-entertainment', name: 'Entertainment', color: '#8b5cf6', icon: 'Film' },
  { id: 'cat-shopping', name: 'Shopping', color: '#ec4899', icon: 'ShoppingBag' },
  { id: 'cat-health', name: 'Health', color: '#f43f5e', icon: 'HeartPulse' },
  { id: 'cat-utilities', name: 'Utilities', color: '#06b6d4', icon: 'Zap' },
  { id: 'cat-housing', name: 'Housing', color: '#f97316', icon: 'Home' },
  { id: 'cat-other', name: 'Other', color: '#64748b', icon: 'Tag' },
];

export const DEFAULT_CATEGORY_NAMES = DEFAULT_CATEGORIES.map(c => c.name);

export function isProjectCategory(
  name?: string | null,
  projectsList?: Array<{ id: string; name: string }>,
  transactions?: Array<{ category?: string; projectId?: string }>,
  recurringTransactions?: Array<{ category?: string; projectId?: string }>
): boolean {
  if (!name || !name.trim()) return false;
  const lower = name.trim().toLowerCase();

  if (projectsList && projectsList.some(p => p.name && p.name.trim().toLowerCase() === lower)) {
    return true;
  }

  if (transactions && transactions.some(t => t.category && t.category.trim().toLowerCase() === lower && Boolean(t.projectId))) {
    return true;
  }

  if (recurringTransactions && recurringTransactions.some(r => r.category && r.category.trim().toLowerCase() === lower && Boolean(r.projectId))) {
    return true;
  }

  return false;
}

export function getCategoryMeta(
  name?: string | null,
  categoriesList?: Category[],
  projectsList?: Array<{ id: string; name: string }>
): { id?: string; name: string; color: string; icon: string } {
  if (!name || !name.trim()) {
    return { name: "", color: "#64748b", icon: "Tag" };
  }

  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();

  // Neutral grey for uncategorised
  if (lower === "uncategorized" || lower === "uncategorised") {
    return { name: trimmed, color: "#64748b", icon: "HelpCircle" };
  }

  // Check if tied to a project
  if (projectsList && projectsList.some(p => p.name && p.name.trim().toLowerCase() === lower)) {
    return {
      name: trimmed,
      color: "#000000",
      icon: "Folder",
    };
  }

  // 1. Check custom categories list if provided
  if (categoriesList && categoriesList.length > 0) {
    const matched = categoriesList.find(c => c.name.toLowerCase() === lower);
    if (matched) return matched;
  }

  // 2. Check defaults
  const def = DEFAULT_CATEGORIES.find(c => c.name.toLowerCase() === lower);
  if (def) return def;

  // 3. Fallback deterministic color and icon
  return {
    name: trimmed,
    color: colorForCategory(trimmed),
    icon: "Tag",
  };
}

export function getCategoryBadgeStyles(color: string) {
  return {
    backgroundColor: "transparent",
    borderColor: `${color}60`,
    iconColor: color,
  };
}
