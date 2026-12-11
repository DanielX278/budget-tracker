import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  title?: string;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  ariaLabel?: string;
  size?: 'xs' | 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
}

interface ThumbRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  size = 'sm',
  fullWidth = false,
  className,
}: SegmentedControlProps<T>) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const buttonRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const hasMeasuredRef = React.useRef(false);
  const [thumbRect, setThumbRect] = React.useState<ThumbRect | null>(null);
  const [enableTransition, setEnableTransition] = React.useState(false);

  const activeIndex = options.findIndex((opt) => opt.value === value);

  const measureThumb = React.useCallback(() => {
    const activeBtn = activeIndex >= 0 ? buttonRefs.current[activeIndex] : null;
    if (!activeBtn || activeBtn.offsetWidth === 0 || activeBtn.offsetHeight === 0) {
      setThumbRect(null);
      return;
    }

    const next: ThumbRect = {
      left: activeBtn.offsetLeft,
      top: activeBtn.offsetTop,
      width: activeBtn.offsetWidth,
      height: activeBtn.offsetHeight,
    };

    setThumbRect((prev) => {
      if (
        prev &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width &&
        prev.height === next.height
      ) {
        return prev;
      }
      return next;
    });

    if (!hasMeasuredRef.current) {
      hasMeasuredRef.current = true;
      requestAnimationFrame(() => setEnableTransition(true));
    }
  }, [activeIndex]);

  React.useLayoutEffect(() => {
    measureThumb();
  }, [measureThumb, options, size, fullWidth]);

  React.useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const container = containerRef.current;
    const activeBtn = activeIndex >= 0 ? buttonRefs.current[activeIndex] : null;
    if (!container) return;

    const ro = new ResizeObserver(() => {
      measureThumb();
    });
    ro.observe(container);
    if (activeBtn) ro.observe(activeBtn);
    return () => ro.disconnect();
  }, [measureThumb, activeIndex]);

  const hasThumb = thumbRect !== null;

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={ariaLabel}
      data-slot="segmented-control"
      className={cn(
        'relative inline-flex items-center gap-0.5 rounded-full bg-muted p-1',
        fullWidth && 'w-full',
        className,
      )}
    >
      {hasThumb && (
        <span
          aria-hidden="true"
          data-slot="segmented-thumb"
          style={{
            width: thumbRect.width,
            height: thumbRect.height,
            transform: `translate3d(${thumbRect.left}px, ${thumbRect.top}px, 0)`,
          }}
          className={cn(
            'pointer-events-none absolute top-0 left-0 z-0 rounded-full bg-white shadow-[0_1px_4px_rgba(22,24,29,0.08),0_0_0_1px_rgba(22,24,29,0.04)]',
            enableTransition &&
              'transition-[transform,width,height] duration-240 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          )}
        />
      )}

      {options.map((opt, index) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            title={opt.title}
            disabled={opt.disabled}
            aria-pressed={active}
            onClick={() => onValueChange(opt.value)}
            className={cn(
              'relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full font-semibold tracking-[-0.005em] tabular-nums transition-[color,transform,opacity] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45 whitespace-nowrap',
              size === 'xs' && 'px-2.5 py-1 text-xs',
              size === 'sm' && 'px-3.5 py-1.5 text-xs',
              size === 'md' && 'px-4 py-2 text-[13px]',
              fullWidth && 'flex-1',
              active
                ? cn(
                    'text-foreground',
                    !hasThumb &&
                      'bg-white shadow-[0_1px_4px_rgba(22,24,29,0.08),0_0_0_1px_rgba(22,24,29,0.04)]',
                  )
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
