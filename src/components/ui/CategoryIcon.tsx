import React from 'react';
import { Tag } from 'lucide-react';
import { CATEGORY_ICON_MAP, getCategoryMeta } from '@/lib/categories';
import { useData } from '@/contexts/DataContext';

interface CategoryIconProps {
  icon?: string;
  name?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function CategoryIcon({ icon, name, className = 'h-3.5 w-3.5', style }: CategoryIconProps) {
  const { categories, projects } = useData();
  let iconKey = icon;

  if (!iconKey && name) {
    const meta = getCategoryMeta(name, categories, projects);
    iconKey = meta.icon;
  }

  const IconComponent = (iconKey && CATEGORY_ICON_MAP[iconKey]) || Tag;
  return <IconComponent className={className} style={style} />;
}
