import type { QueueItem } from '../model/types';

export function formatPrice(price: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).format(price);
  } catch {
    return `${price.toFixed(2)} ${currency}`;
  }
}

/** "VG+ / VG" with unknown grades left out. */
export function conditionLine(item: Pick<QueueItem, 'mediaCondition' | 'sleeveCondition'>): string {
  return [item.mediaCondition, item.sleeveCondition].filter(Boolean).join(' / ');
}

/** "EUR 14.00 · VG+ / VG · seller" */
export function listingLine(item: QueueItem): string {
  return [formatPrice(item.price, item.currency), conditionLine(item), item.seller].filter(Boolean).join(' · ');
}
