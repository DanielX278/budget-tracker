import {
  NeedsReviewQueue,
  type NeedsReviewQueueProps,
} from '@/components/transactions/NeedsReviewQueue';

export type NeedsReviewBannerProps = Omit<NeedsReviewQueueProps, 'surface' | 'showHeader'>;

export function NeedsReviewBanner(props: NeedsReviewBannerProps) {
  return <NeedsReviewQueue {...props} surface="amber" showHeader />;
}
