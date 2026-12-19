import {
  NeedsReviewQueue,
  type NeedsReviewQueueProps,
} from '@/components/transactions/NeedsReviewQueue';

export type NeedsReviewBannerProps = Omit<NeedsReviewQueueProps, 'surface' | 'showHeader'>;

export function NeedsReviewBanner({ maxVisibleItems = 5, ...props }: NeedsReviewBannerProps) {
  return <NeedsReviewQueue {...props} maxVisibleItems={maxVisibleItems} surface="amber" showHeader />;
}
