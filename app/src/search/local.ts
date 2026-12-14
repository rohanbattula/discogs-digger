import type { Listing } from '../model/types';

export interface IndexEntry {
  listing: Listing;
  haystack: string;
}

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** Searchable text: artist, title, label names and catalog numbers (DECISIONS "Search tab"). */
export function buildIndex(listings: Listing[]): IndexEntry[] {
  return listings
    .filter((l) => l.status === 'for_sale')
    .map((listing) => ({
      listing,
      haystack: fold(
        [listing.artist, listing.title, listing.catno ?? '', ...(listing.release?.labels ?? []).flatMap((x) => [x.name, x.catno])].join(' '),
      ),
    }));
}

export interface ReleaseHit {
  releaseId: number;
  artist: string;
  title: string;
  thumb: string | null;
  /** Cheapest copy first. */
  copies: Listing[];
}

export const MIN_QUERY = 2;

export function tokens(query: string): string[] {
  return fold(query).split(/\s+/).filter(Boolean);
}

/** Every word must appear. Matches group by release; `priceOf` orders the copies. */
export function searchIndex(
  index: IndexEntry[],
  query: string,
  priceOf: (l: Listing) => number,
  limit = 50,
): { hits: ReleaseHit[]; total: number } {
  const words = tokens(query);
  if (words.join('').length < MIN_QUERY) return { hits: [], total: 0 };
  const groups = new Map<number, ReleaseHit>();
  for (const { listing, haystack } of index) {
    if (!words.every((w) => haystack.includes(w))) continue;
    const g = groups.get(listing.releaseId);
    if (g) g.copies.push(listing);
    else groups.set(listing.releaseId, { releaseId: listing.releaseId, artist: listing.artist, title: listing.title, thumb: listing.thumb, copies: [listing] });
  }
  const all = [...groups.values()];
  for (const g of all) g.copies.sort((a, b) => priceOf(a) - priceOf(b));
  all.sort((a, b) => b.copies.length - a.copies.length || a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
  return { hits: all.slice(0, limit), total: all.length };
}

export const RECENT_KEY = 'search.recent';
const MAX_RECENT = 8;

export function addRecent(list: string[], query: string): string[] {
  const q = query.trim();
  if (q.length < MIN_QUERY) return list;
  return [q, ...list.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, MAX_RECENT);
}

export function parseRecent(raw: string | null): string[] {
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}
