import type { FxRates } from '../../fx/rates';
import type { Listing, ReleaseInfo } from '../../model/types';
import { applyFilters, computeFacets, decadesIn, prepare, type FilterContext } from '../engine';
import {
  DEFAULT_FILTERS,
  activeChips,
  deserializeFilters,
  filterReducer,
  filtersNeedRelease,
  serializeFilters,
  summarizeFilters,
  type Filters,
} from '../state';

const release = (o: Partial<ReleaseInfo> = {}): ReleaseInfo => ({
  id: 1,
  year: 1999,
  country: 'DE',
  labels: [{ name: 'Basic Channel', catno: 'BC-01' }],
  styles: ['Dub Techno'],
  formatDescriptions: ['12"', 'EP'],
  videos: [{ id: 'v', title: 't' }],
  masterId: null,
  ...o,
});

let n = 0;
const listing = (o: Partial<Listing> = {}): Listing => {
  n += 1;
  return {
    id: n,
    seller: 's',
    releaseId: 1000 + n,
    artist: 'Artist',
    title: `Title ${n}`,
    format: 'Vinyl, 12", 33 ⅓ RPM',
    catno: null,
    thumb: null,
    price: 10,
    currency: 'USD',
    mediaCondition: 'VG+',
    sleeveCondition: 'VG+',
    comments: '',
    postedAt: '2026-01-01T00:00:00Z',
    firstSeenAt: '2026-01-01T00:00:00Z',
    status: 'for_sale',
    release: release(),
    noAudio: false,
    ...o,
  };
};

const rates: FxRates = { base: 'USD', date: 'd', fetchedAt: 0, rates: { USD: 1, EUR: 0.5 } };
const ctx = (o: Partial<FilterContext> = {}): FilterContext => ({
  passedReleaseIds: new Set(),
  lastVisitAt: null,
  rates,
  currency: 'USD',
  ...o,
});
const run = (ls: Listing[], f: Partial<Filters>, c: FilterContext = ctx()) =>
  applyFilters(prepare(ls), { ...DEFAULT_FILTERS, ...f }, c);
const ids = (ls: Listing[]) => ls.map((l) => l.id);

describe('filters', () => {
  it('styles are any-of', () => {
    const a = listing({ release: release({ styles: ['Techno'] }) });
    const b = listing({ release: release({ styles: ['Ambient', 'Dub Techno'] }) });
    const c = listing({ release: release({ styles: ['House'] }) });
    expect(ids(run([a, b, c], { styles: ['Dub Techno', 'Techno'] })).sort()).toEqual([a.id, b.id].sort());
  });

  it('formats come from the inventory string and release descriptions', () => {
    const l12 = listing();
    const l7 = listing({ format: 'Vinyl, 7", 45 RPM', release: release({ formatDescriptions: ['7"'] }) });
    const pending = listing({ release: null });
    expect(ids(run([l12, l7, pending], { formats: ['12"'] })).sort()).toEqual([l12.id, pending.id].sort());
    expect(run([l12, l7], { formats: ['EP'] })).toEqual([l12]);
  });

  it('editions', () => {
    const re = listing({ release: release({ formatDescriptions: ['12"', 'Reissue'] }) });
    const orig = listing();
    const ltd = listing({ release: release({ formatDescriptions: ['12"', 'Limited Edition'] }) });
    const wl = listing({ format: 'Vinyl, 12", White Label' });
    expect(run([re, orig, ltd, wl], { editions: ['Reissue'] })).toEqual([re]);
    expect(ids(run([re, orig, ltd, wl], { editions: ['Original press'] }))).not.toContain(re.id);
    expect(run([re, orig, ltd, wl], { editions: ['Limited'] })).toEqual([ltd]);
    expect(run([re, orig, ltd, wl], { editions: ['White Label'] })).toEqual([wl]);
  });

  it('minimum media grade', () => {
    const nm = listing({ mediaCondition: 'NM' });
    const vg = listing({ mediaCondition: 'VG' });
    const none = listing({ mediaCondition: null });
    expect(run([nm, vg, none], { minMedia: 'VG+' })).toEqual([nm]);
    expect(run([nm, vg, none], { minMedia: 'VG' })).toHaveLength(2);
  });

  it('sleeve minimum with and without generic sleeves', () => {
    const good = listing({ sleeveCondition: 'NM' });
    const bad = listing({ sleeveCondition: 'G' });
    const generic = listing({ sleeveCondition: 'Generic' });
    const none = listing({ sleeveCondition: null });
    expect(run([good, bad, generic, none], { minSleeve: 'VG+' })).toEqual([good]);
    expect(run([good, bad, generic, none], { minSleeve: 'VG+', includeGenericSleeve: true })).toHaveLength(3);
  });

  it('price range converts to the user currency', () => {
    const usd = listing({ price: 20 });
    const eur = listing({ price: 10, currency: 'EUR' }); // 20 USD
    const cheap = listing({ price: 5 });
    expect(run([usd, eur, cheap], { priceMax: 15 })).toEqual([cheap]);
    expect(run([usd, eur, cheap], { priceMin: 15 })).toHaveLength(2);
    expect(run([usd, eur, cheap], { priceMin: 15 }, ctx({ currency: 'EUR' }))).toHaveLength(0);
  });

  it('price filter keeps listings it cannot convert', () => {
    const odd = listing({ price: 100, currency: 'XXX' });
    expect(run([odd], { priceMax: 5 })).toEqual([odd]);
  });

  it('year range excludes unknown years', () => {
    const a = listing({ release: release({ year: 1995 }) });
    const b = listing({ release: release({ year: 2005 }) });
    const c = listing({ release: release({ year: null }) });
    expect(run([a, b, c], { yearMin: 1990, yearMax: 1999 })).toEqual([a]);
    expect(run([a, b, c], { yearMin: 2000 })).toEqual([b]);
  });

  it('labels and countries', () => {
    const a = listing({ release: release({ labels: [{ name: 'Chain Reaction', catno: 'CR1' }], country: 'UK' }) });
    const b = listing();
    expect(run([a, b], { labels: ['chain reaction'] })).toEqual([a]);
    expect(run([a, b], { countries: ['DE'] })).toEqual([b]);
  });

  it('has playable audio', () => {
    const ok = listing();
    const dead = listing({ noAudio: true });
    const none = listing({ release: release({ videos: [] }) });
    expect(run([ok, dead, none], { hasAudio: true })).toEqual([ok]);
  });

  it('text query matches artist, title, label and catalog number, accent-free', () => {
    const a = listing({ artist: 'Jean Michel Jarré', title: 'Oxygène' });
    const b = listing({ catno: 'XYZ-9' });
    const c = listing({ release: release({ labels: [{ name: 'Honest Jon', catno: 'HJP-1' }] }) });
    expect(run([a, b, c], { query: 'oxygene jarre' })).toEqual([a]);
    expect(run([a, b, c], { query: 'xyz-9' })).toEqual([b]);
    expect(run([a, b, c], { query: 'honest hjp' })).toEqual([c]);
  });

  it('pending lookups match filters that need no release data only', () => {
    const p = listing({ release: null, mediaCondition: 'NM' });
    expect(run([p], { minMedia: 'VG+' })).toEqual([p]);
    expect(run([p], { styles: ['Techno'] })).toEqual([]);
    expect(run([p], { yearMin: 1990 })).toEqual([]);
    expect(run([p], { hasAudio: true })).toEqual([]);
    expect(run([p], { labels: ['x'] })).toEqual([]);
    expect(run([p], { countries: ['DE'] })).toEqual([]);
  });

  it('passed releases are hidden unless shown', () => {
    const a = listing();
    const b = listing();
    const c = ctx({ passedReleaseIds: new Set([a.releaseId]) });
    expect(run([a, b], {}, c)).toEqual([b]);
    expect(run([a, b], { showPassed: true }, c)).toHaveLength(2);
  });

  it('new since last visit', () => {
    const old = listing({ firstSeenAt: '2026-01-01T00:00:00Z' });
    const fresh = listing({ firstSeenAt: '2026-03-01T00:00:00Z' });
    const c = ctx({ lastVisitAt: '2026-02-01T00:00:00Z' });
    expect(run([old, fresh], { newSinceLastVisit: true }, c)).toEqual([fresh]);
    expect(run([old, fresh], { newSinceLastVisit: true })).toHaveLength(2);
  });

  it('hide heard', () => {
    const a = listing();
    const b = listing();
    expect(run([a, b], { hideHeard: true }, ctx({ heardReleaseIds: new Set([a.releaseId]) }))).toEqual([b]);
  });

  it('combines filters', () => {
    const hit = listing({ price: 8, mediaCondition: 'NM' });
    const pricey = listing({ price: 30, mediaCondition: 'NM' });
    const worn = listing({ price: 8, mediaCondition: 'G' });
    const wrongStyle = listing({ price: 8, release: release({ styles: ['House'] }) });
    expect(
      run([hit, pricey, worn, wrongStyle], { styles: ['Dub Techno'], formats: ['12"'], minMedia: 'VG+', priceMax: 15 }),
    ).toEqual([hit]);
  });
});

describe('sorting', () => {
  it('by price both ways, in the user currency', () => {
    const a = listing({ price: 12 });
    const b = listing({ price: 5, currency: 'EUR' }); // 10 USD
    const c = listing({ price: 30 });
    expect(ids(run([a, b, c], { sortKey: 'price', sortDir: 'asc' }))).toEqual([b.id, a.id, c.id]);
    expect(ids(run([a, b, c], { sortKey: 'price', sortDir: 'desc' }))).toEqual([c.id, a.id, b.id]);
  });
  it('by date listed', () => {
    const a = listing({ postedAt: '2026-01-01T00:00:00Z' });
    const b = listing({ postedAt: '2026-02-01T00:00:00Z' });
    expect(ids(run([a, b], { sortKey: 'date', sortDir: 'desc' }))).toEqual([b.id, a.id]);
  });
  it('by condition, best first when ascending', () => {
    const a = listing({ mediaCondition: 'VG' });
    const b = listing({ mediaCondition: 'NM' });
    const c = listing({ mediaCondition: 'NM', sleeveCondition: 'G' });
    expect(ids(run([a, b, c], { sortKey: 'condition', sortDir: 'asc' }))).toEqual([b.id, c.id, a.id]);
  });
  it('by year puts unknown years last either way', () => {
    const a = listing({ release: release({ year: 2001 }) });
    const b = listing({ release: release({ year: 1993 }) });
    const c = listing({ release: null });
    expect(ids(run([a, b, c], { sortKey: 'year', sortDir: 'asc' }))).toEqual([b.id, a.id, c.id]);
    expect(ids(run([a, b, c], { sortKey: 'year', sortDir: 'desc' }))).toEqual([a.id, b.id, c.id]);
  });
  it('by artist and title ignoring case and accents', () => {
    const a = listing({ artist: 'Émile', title: 'b' });
    const b = listing({ artist: 'adam', title: 'z' });
    const c = listing({ artist: 'Émile', title: 'a' });
    expect(ids(run([a, b, c], { sortKey: 'artist', sortDir: 'asc' }))).toEqual([b.id, c.id, a.id]);
    expect(ids(run([a, b, c], { sortKey: 'title', sortDir: 'asc' }))).toEqual([c.id, a.id, b.id]);
  });
});

describe('facets', () => {
  it('counts only what the seller has', () => {
    const ls = [
      listing({ release: release({ styles: ['Techno', 'Acid'], year: 1991, country: 'UK' }), price: 5 }),
      listing({ release: release({ styles: ['Techno'], year: 2004, country: 'UK' }), price: 40 }),
      listing({ release: null, price: 10 }),
    ];
    const f = computeFacets(prepare(ls), ctx());
    expect(f.styles).toEqual([
      { value: 'Techno', count: 2 },
      { value: 'Acid', count: 1 },
    ]);
    expect(f.countries).toEqual([{ value: 'UK', count: 2 }]);
    expect(f.labels).toEqual([{ value: 'Basic Channel', count: 2 }]);
    expect(f.yearSpan).toEqual({ min: 1991, max: 2004 });
    expect(f.priceSpan).toEqual({ min: 5, max: 40 });
    expect(decadesIn(f.yearSpan)).toEqual([1990, 2000]);
  });
  it('is empty for no listings', () => {
    const f = computeFacets([], ctx());
    expect(f.styles).toEqual([]);
    expect(f.yearSpan).toBeNull();
    expect(f.priceSpan).toBeNull();
  });
});

describe('state', () => {
  it('reducer toggles and resets but keeps the sort', () => {
    let s = filterReducer(DEFAULT_FILTERS, { type: 'toggleStyle', value: 'Techno' });
    s = filterReducer(s, { type: 'setSort', key: 'price' });
    expect(s.styles).toEqual(['Techno']);
    expect(s.sortDir).toBe('asc');
    s = filterReducer(s, { type: 'toggleStyle', value: 'Techno' });
    expect(s.styles).toEqual([]);
    s = filterReducer(s, { type: 'setMinMedia', value: 'NM' });
    s = filterReducer(s, { type: 'reset' });
    expect(s).toEqual({ ...DEFAULT_FILTERS, sortKey: 'price', sortDir: 'asc' });
  });

  it('round-trips through JSON', () => {
    const f: Filters = {
      ...DEFAULT_FILTERS,
      styles: ['Dub Techno'],
      formats: ['12"'],
      minMedia: 'VG+',
      includeGenericSleeve: true,
      priceMax: 15,
      yearMin: 1990,
      yearMax: 1999,
      labels: ['Basic Channel'],
      query: 'dub',
      sortKey: 'price',
      sortDir: 'asc',
      newSinceLastVisit: true,
    };
    expect(deserializeFilters(serializeFilters(f))).toEqual(f);
    expect(JSON.parse(serializeFilters(f)).v).toBe(1);
  });

  it('falls back safely on bad or newer JSON', () => {
    expect(deserializeFilters('nope')).toEqual(DEFAULT_FILTERS);
    expect(deserializeFilters(JSON.stringify({ v: 99, styles: ['x'] }))).toEqual(DEFAULT_FILTERS);
    expect(deserializeFilters(JSON.stringify({ v: 1, styles: 'x', minMedia: 'Z' }))).toEqual(DEFAULT_FILTERS);
  });

  it('summarizes for naming a Dig', () => {
    expect(
      summarizeFilters({ ...DEFAULT_FILTERS, styles: ['Dub Techno'], formats: ['12"'], minMedia: 'VG+', priceMax: 15 }),
    ).toBe('Dub Techno 12" VG+ under $15');
    expect(summarizeFilters(DEFAULT_FILTERS)).toBe('All records');
    expect(summarizeFilters({ ...DEFAULT_FILTERS, yearMin: 1990, yearMax: 1999, priceMax: 20 }, 'EUR')).toBe(
      '1990s under €20',
    );
  });

  it('lists active chips that clear themselves', () => {
    const f: Filters = { ...DEFAULT_FILTERS, styles: ['Techno'], priceMax: 20, hasAudio: true };
    const chips = activeChips(f, 'USD');
    expect(chips.map((c) => c.label)).toEqual(['Techno', 'under $20', 'Has audio']);
    let s = f;
    for (const c of chips) s = filterReducer(s, c.clear);
    expect(activeChips(s, 'USD')).toEqual([]);
  });
});

describe('performance (FR-4.4)', () => {
  it('filters and sorts 10,000 listings in under 100 ms', () => {
    const styles = ['Techno', 'House', 'Dub Techno', 'Ambient', 'Electro'];
    const grades = ['M', 'NM', 'VG+', 'VG', 'G+'] as const;
    const many: Listing[] = [];
    for (let i = 0; i < 10_000; i++) {
      many.push(
        listing({
          artist: `Artist ${i % 500}`,
          price: 3 + (i % 80),
          currency: i % 3 === 0 ? 'EUR' : 'USD',
          mediaCondition: grades[i % 5],
          postedAt: new Date(2026, 0, 1 + (i % 300)).toISOString(),
          release: release({ styles: [styles[i % 5]], year: 1985 + (i % 40) }),
        }),
      );
    }
    const prepared = prepare(many);
    const f: Filters = {
      ...DEFAULT_FILTERS,
      styles: ['Techno', 'Dub Techno'],
      formats: ['12"'],
      minMedia: 'VG+',
      priceMax: 40,
      query: 'artist',
      sortKey: 'price',
      sortDir: 'asc',
    };
    applyFilters(prepared, f, ctx()); // warm up
    const start = performance.now();
    const out = applyFilters(prepared, { ...f, priceMax: 30 }, ctx());
    const ms = performance.now() - start;
    expect(out.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(100);
  });
});

describe('filtersNeedRelease', () => {
  it('is true for filters that read release details only', () => {
    expect(filtersNeedRelease(DEFAULT_FILTERS)).toBe(false);
    expect(filtersNeedRelease({ ...DEFAULT_FILTERS, yearMin: 2010 })).toBe(true);
    expect(filtersNeedRelease({ ...DEFAULT_FILTERS, styles: ['Techno'] })).toBe(true);
    expect(filtersNeedRelease({ ...DEFAULT_FILTERS, minMedia: 'VG+' })).toBe(false);
  });
});
