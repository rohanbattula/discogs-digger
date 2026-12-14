import type { CrateItem } from '../db';
import { convert, formatPrice, type FxRates } from '../fx/rates';
import type { ListingStatus } from '../model/types';

export interface CrateGroup {
  seller: string;
  items: CrateItem[];
}

/** Sellers with the most recently crated record first; items newest first. */
export function groupBySeller(items: CrateItem[]): CrateGroup[] {
  const sorted = [...items].sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt));
  const map = new Map<string, CrateGroup>();
  for (const item of sorted) {
    const key = item.seller.toLowerCase();
    const g = map.get(key) ?? { seller: item.seller, items: [] };
    g.items.push(item);
    map.set(key, g);
  }
  return [...map.values()];
}

export function recent(items: CrateItem[]): CrateItem[] {
  return [...items].sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt));
}

/** Sold or removed, from a fresh check or from the stored snapshot. */
export function isUnavailable(item: CrateItem, checked: ReadonlyMap<number, ListingStatus>): boolean {
  const s = checked.get(item.listingId) ?? item.listing.status;
  return s === 'sold' || s === 'removed';
}

/**
 * The group's total in the user's currency ("≈" when converted). Items that
 * are gone are left out. Null when nothing is left or a price can't be converted.
 */
export function subtotal(
  items: CrateItem[],
  checked: ReadonlyMap<number, ListingStatus>,
  currency: string,
  rates: FxRates | null,
): string | null {
  const live = items.filter((i) => !isUnavailable(i, checked));
  if (live.length === 0) return null;
  let sum = 0;
  let converted = false;
  for (const { listing } of live) {
    if (listing.currency.toUpperCase() !== currency.toUpperCase()) converted = true;
    const v = convert(listing.price, listing.currency, currency, rates);
    if (v === null) return null;
    sum += v;
  }
  return converted ? `≈${formatPrice(sum, currency)}` : formatPrice(sum, currency);
}

export function itemCountText(n: number): string {
  return `${n} ${n === 1 ? 'record' : 'records'}`;
}
