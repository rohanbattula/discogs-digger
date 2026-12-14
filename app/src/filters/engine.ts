// The filter engine: pure functions, no React. prepare() once per inventory,
// applyFilters() on every change (FR-4.4: under 100 ms for 10,000 listings).

import { convert, type FxRates } from '../fx/rates';
import { gradeRank, type Listing } from '../model/types';
import type { Filters } from './state';

export interface PreparedListing {
  listing: Listing;
  /** Lowercased, accent-free artist, title, catalog numbers and labels. */
  search: string;
  mediaRank: number | null;
  /** On the M..P scale only. */
  sleeveRank: number | null;
  /** Generic, No Cover, Not Graded or no sleeve grade at all. */
  sleeveOffScale: boolean;
  /** Lowercased format words from the inventory string and the release. */
  tokens: Set<string>;
  hasRelease: boolean;
  year: number | null;
  styles: string[];
  labels: string[];
  country: string | null;
  playable: boolean;
  postedAt: number;
  firstSeenAt: number;
  artistKey: string;
  titleKey: string;
}

export interface FilterContext {
  passedReleaseIds: ReadonlySet<number>;
  /** ISO time of the previous visit; null when there was none. */
  lastVisitAt: string | null;
  rates: FxRates | null;
  /** The user's currency, for price filters and price sorting. */
  currency: string;
  /** Releases already played (v1 extras). */
  heardReleaseIds?: ReadonlySet<number>;
}

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const time = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
};

export function prepare(listings: readonly Listing[]): PreparedListing[] {
  return listings.map((l) => {
    const r = l.release;
    const tokens = new Set<string>();
    for (const part of l.format.split(',')) tokens.add(part.trim().toLowerCase());
    if (r) for (const d of r.formatDescriptions) tokens.add(d.trim().toLowerCase());
    const labels = r ? r.labels.map((x) => x.name) : [];
    const search = normalize(
      [l.artist, l.title, l.catno ?? '', ...(r ? r.labels.flatMap((x) => [x.name, x.catno]) : [])].join(' '),
    );
    const sleeveRank = gradeRank(l.sleeveCondition);
    return {
      listing: l,
      search,
      mediaRank: gradeRank(l.mediaCondition),
      sleeveRank,
      sleeveOffScale: sleeveRank === null,
      tokens,
      hasRelease: r !== null,
      year: r && r.year ? r.year : null,
      styles: r ? r.styles : [],
      labels,
      country: r?.country ?? null,
      playable: r !== null && r.videos.length > 0 && !l.noAudio,
      postedAt: time(l.postedAt),
      firstSeenAt: time(l.firstSeenAt),
      artistKey: normalize(l.artist),
      titleKey: normalize(l.title),
    };
  });
}

function matchesFormat(p: PreparedListing, f: string): boolean {
  const t = p.tokens;
  if (f === 'Single') return t.has('single') || t.has('maxi-single');
  return t.has(f.toLowerCase());
}

function matchesEdition(p: PreparedListing, e: string): boolean {
  const t = p.tokens;
  switch (e) {
    case 'Reissue':
      return t.has('reissue') || t.has('repress');
    case 'Original press':
      return !(t.has('reissue') || t.has('repress') || t.has('remastered'));
    case 'Limited':
      return t.has('limited edition');
    case 'White Label':
      return t.has('white label');
    default:
      return t.has(e.toLowerCase());
  }
}

/** Price in the user's currency, or null when the rates can't say. */
function makePriceConverter(ctx: FilterContext) {
  const factors = new Map<string, number | null>();
  return (p: PreparedListing): number | null => {
    const cur = p.listing.currency;
    let k = factors.get(cur);
    if (k === undefined) {
      k = convert(1, cur, ctx.currency, ctx.rates);
      factors.set(cur, k);
    }
    return k === null ? null : p.listing.price * k;
  };
}

function compareNullsLast(a: number | null, b: number | null, dir: 1 | -1): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a - b) * dir;
}

export function applyFilters(
  prepared: readonly PreparedListing[],
  f: Filters,
  ctx: FilterContext,
): Listing[] {
  const tokens = normalize(f.query).split(/\s+/).filter(Boolean);
  const styles = f.styles.length ? new Set(f.styles) : null;
  const labels = f.labels.length ? new Set(f.labels.map((x) => x.toLowerCase())) : null;
  const countries = f.countries.length ? new Set(f.countries) : null;
  const minMedia = f.minMedia ? gradeRank(f.minMedia) : null;
  const minSleeve = f.minSleeve ? gradeRank(f.minSleeve) : null;
  const lastVisit = ctx.lastVisitAt ? time(ctx.lastVisitAt) : null;
  const price = makePriceConverter(ctx);
  const needsPrice = f.priceMin !== null || f.priceMax !== null;
  const needsYear = f.yearMin !== null || f.yearMax !== null;

  const out: PreparedListing[] = [];
  for (const p of prepared) {
    if (!f.showPassed && ctx.passedReleaseIds.has(p.listing.releaseId)) continue;
    if (f.hideHeard && ctx.heardReleaseIds?.has(p.listing.releaseId)) continue;
    if (f.newSinceLastVisit && lastVisit !== null && p.firstSeenAt <= lastVisit) continue;
    if (minMedia !== null && (p.mediaRank === null || p.mediaRank > minMedia)) continue;
    if (minSleeve !== null) {
      if (p.sleeveOffScale ? !f.includeGenericSleeve : (p.sleeveRank as number) > minSleeve) continue;
    }
    if (needsPrice) {
      const v = price(p);
      // Unknown rate: let it through rather than hide stock because the feed is missing.
      if (v !== null) {
        if (f.priceMin !== null && v < f.priceMin) continue;
        if (f.priceMax !== null && v > f.priceMax) continue;
      }
    }
    if (f.formats.length && !f.formats.some((x) => matchesFormat(p, x))) continue;
    if (f.editions.length && !f.editions.some((x) => matchesEdition(p, x))) continue;
    if (f.hasAudio && !p.playable) continue;
    if (styles && !p.styles.some((s) => styles.has(s))) continue;
    if (needsYear) {
      if (p.year === null) continue;
      if (f.yearMin !== null && p.year < f.yearMin) continue;
      if (f.yearMax !== null && p.year > f.yearMax) continue;
    }
    if (labels && !p.labels.some((l) => labels.has(l.toLowerCase()))) continue;
    if (countries && (p.country === null || !countries.has(p.country))) continue;
    if (tokens.length && !tokens.every((t) => p.search.includes(t))) continue;
    out.push(p);
  }

  const dir = f.sortDir === 'asc' ? 1 : -1;
  const cmp = ((): ((a: PreparedListing, b: PreparedListing) => number) => {
    switch (f.sortKey) {
      case 'price': {
        const cache = new Map<PreparedListing, number | null>();
        const v = (p: PreparedListing) => {
          let x = cache.get(p);
          if (x === undefined) {
            x = price(p) ?? p.listing.price;
            cache.set(p, x);
          }
          return x;
        };
        return (a, b) => compareNullsLast(v(a), v(b), dir);
      }
      case 'date':
        return (a, b) => compareNullsLast(a.postedAt, b.postedAt, dir);
      case 'condition':
        // Rank 0 is mint, so ascending is best first.
        return (a, b) =>
          compareNullsLast(a.mediaRank, b.mediaRank, dir) ||
          compareNullsLast(a.sleeveRank, b.sleeveRank, dir);
      case 'year':
        return (a, b) => compareNullsLast(a.year, b.year, dir);
      case 'artist':
        return (a, b) => dir * a.artistKey.localeCompare(b.artistKey) || a.titleKey.localeCompare(b.titleKey);
      case 'title':
        return (a, b) => dir * a.titleKey.localeCompare(b.titleKey) || a.artistKey.localeCompare(b.artistKey);
    }
  })();
  out.sort((a, b) => cmp(a, b) || a.listing.id - b.listing.id);
  return out.map((p) => p.listing);
}

// ---- Facets (FR-4.6) ----

export interface FacetCount {
  value: string;
  count: number;
}

export interface Facets {
  styles: FacetCount[];
  labels: FacetCount[];
  countries: FacetCount[];
  yearSpan: { min: number; max: number } | null;
  /** In the user's currency; null when nothing could be converted. */
  priceSpan: { min: number; max: number } | null;
}

function tally(values: Iterable<string>): FacetCount[] {
  const m = new Map<string, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** What the current seller's stock offers: only values that exist, with counts. */
export function computeFacets(prepared: readonly PreparedListing[], ctx: FilterContext): Facets {
  const price = makePriceConverter(ctx);
  const styles: string[] = [];
  const labels: string[] = [];
  const countries: string[] = [];
  let yMin = Infinity;
  let yMax = -Infinity;
  let pMin = Infinity;
  let pMax = -Infinity;
  for (const p of prepared) {
    styles.push(...p.styles);
    // A label counts once per listing even if it appears twice on the release.
    labels.push(...new Set(p.labels));
    if (p.country) countries.push(p.country);
    if (p.year !== null) {
      if (p.year < yMin) yMin = p.year;
      if (p.year > yMax) yMax = p.year;
    }
    const v = price(p);
    if (v !== null) {
      if (v < pMin) pMin = v;
      if (v > pMax) pMax = v;
    }
  }
  return {
    styles: tally(styles),
    labels: tally(labels),
    countries: tally(countries),
    yearSpan: yMin <= yMax ? { min: yMin, max: yMax } : null,
    priceSpan: pMin <= pMax ? { min: pMin, max: pMax } : null,
  };
}

/** Which decades appear in the span, for the decade shortcuts. */
export function decadesIn(span: { min: number; max: number } | null): number[] {
  if (!span) return [];
  const out: number[] = [];
  for (let d = Math.floor(span.min / 10) * 10; d <= span.max; d += 10) out.push(d);
  return out;
}

