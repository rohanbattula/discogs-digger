import type { Listing } from '../model/types';

/** True when the phone first saw the listing after the previous visit (v1 extras). No previous visit: nothing is new. */
export function isNewSince(firstSeenAt: string, lastVisitAt: string | null): boolean {
  if (!lastVisitAt) return false;
  const seen = Date.parse(firstSeenAt);
  const visit = Date.parse(lastVisitAt);
  if (Number.isNaN(seen) || Number.isNaN(visit)) return false;
  return seen > visit;
}

/** "NM / VG+" style condition line; a missing sleeve grade reads as "no sleeve grade". */
export function conditionLine(l: Pick<Listing, 'mediaCondition' | 'sleeveCondition'>): string {
  const media = l.mediaCondition ?? '?';
  return l.sleeveCondition ? `${media} / ${l.sleeveCondition}` : media;
}

/** Up to `max` style names for the row's chips. */
export function styleChips(l: Pick<Listing, 'release'>, max = 3): string[] {
  return l.release ? l.release.styles.slice(0, max) : [];
}

/** Release ids the user has played at least one track of, from the listings on screen. */
export function heardReleaseIdsFor(listings: readonly Listing[], heardListingIds: ReadonlySet<number>): Set<number> {
  const out = new Set<number>();
  for (const l of listings) if (heardListingIds.has(l.id)) out.add(l.releaseId);
  return out;
}

/** A row's meta line in two parts: the label, which a row shortens first, and "cat# · year · format", which it keeps whole. */
export function metaParts(l: Pick<Listing, 'catno' | 'release'>): { label: string; rest: string } {
  const r = l.release;
  const label = r?.labels[0];
  const format = r ? r.formatDescriptions.filter((d) => /^(\d+"|LP|EP|Maxi-Single|Single|Album)$/i.test(d)).slice(0, 2).join(' ') : '';
  const known = (xs: (string | number | null | undefined)[]) => xs.filter((x) => x !== undefined && x !== null && x !== '').join(' · ');
  return { label: label?.name ?? '', rest: known([l.catno || label?.catno, r?.year, format]) };
}

/** "Label · cat# · year · format" for a row's meta line; leaves out what isn't known. */
export function metaLine(l: Pick<Listing, 'catno' | 'release'>): string {
  const { label, rest } = metaParts(l);
  return [label, rest].filter(Boolean).join(' · ');
}
