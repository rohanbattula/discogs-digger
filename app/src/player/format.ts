import { convert, formatPrice as formatFxPrice, type FxRates } from '../fx/rates';
import type { Listing, QueueItem } from '../model/types';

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

/** "Label · CAT 001 · 2004 · 12", EP" with what is unknown left out. */
export function releaseLine(listing: Listing | null): string {
  if (!listing) return '';
  const label = listing.release?.labels[0];
  const catno = label?.catno || listing.catno || '';
  const format = listing.release?.formatDescriptions.length
    ? listing.release.formatDescriptions.join(' ')
    : listing.format;
  return [label?.name, catno, listing.release?.year, format].filter(Boolean).join(' · ');
}

/** "€14.00 ≈ $15.20 · VG+ / VG · seller": the seller's price, then ours when it differs. */
export function sellerLine(item: QueueItem, currency: string, rates: FxRates | null): string {
  const own = formatPrice(item.price, item.currency);
  const converted = item.currency.toUpperCase() === currency.toUpperCase() ? null : convert(item.price, item.currency, currency, rates);
  const price = converted === null ? own : `${own} ≈ ${formatFxPrice(converted, currency)}`;
  return [price, conditionLine(item), item.seller].filter(Boolean).join(' · ');
}
