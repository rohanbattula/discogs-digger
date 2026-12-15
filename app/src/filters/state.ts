// Filter state: shape, reducer, JSON round trip, and short descriptions.

import { GRADES, type Grade } from '../model/types';
import { currencySymbol } from '../fx/rates';

export const FORMAT_OPTIONS = ['12"', '10"', '7"', 'LP', 'EP', 'Single'] as const;
export const EDITION_OPTIONS = ['Original press', 'Reissue', 'Limited', 'White Label'] as const;
export const SORT_KEYS = ['date', 'price', 'condition', 'year', 'artist', 'title'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = 'asc' | 'desc';

export const SORT_LABELS: Record<SortKey, string> = {
  date: 'Date listed',
  price: 'Price',
  condition: 'Condition',
  year: 'Year',
  artist: 'Artist',
  title: 'Title',
};

/** The direction people expect first: newest, cheapest, best condition, oldest, A to Z. */
export function defaultDir(key: SortKey): SortDir {
  return key === 'date' ? 'desc' : 'asc';
}

export interface Filters {
  styles: string[];
  formats: string[];
  editions: string[];
  /** Worst media grade accepted. */
  minMedia: Grade | null;
  /** Worst sleeve grade accepted. */
  minSleeve: Grade | null;
  /** Let Generic, No Cover, Not Graded and missing sleeves through the sleeve minimum. */
  includeGenericSleeve: boolean;
  /** In the user's currency (converted, approximate). */
  priceMin: number | null;
  priceMax: number | null;
  yearMin: number | null;
  yearMax: number | null;
  labels: string[];
  countries: string[];
  hasAudio: boolean;
  query: string;
  sortKey: SortKey;
  sortDir: SortDir;
  showPassed: boolean;
  newSinceLastVisit: boolean;
  hideHeard: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  styles: [],
  formats: [],
  editions: [],
  minMedia: null,
  minSleeve: null,
  includeGenericSleeve: false,
  priceMin: null,
  priceMax: null,
  yearMin: null,
  yearMax: null,
  labels: [],
  countries: [],
  hasAudio: false,
  query: '',
  sortKey: 'date',
  sortDir: 'desc',
  showPassed: false,
  newSinceLastVisit: false,
  hideHeard: false,
};

export type FilterAction =
  | { type: 'toggleStyle'; value: string }
  | { type: 'toggleFormat'; value: string }
  | { type: 'toggleEdition'; value: string }
  | { type: 'toggleLabel'; value: string }
  | { type: 'toggleCountry'; value: string }
  | { type: 'setMinMedia'; value: Grade | null }
  | { type: 'setMinSleeve'; value: Grade | null }
  | { type: 'setIncludeGenericSleeve'; value: boolean }
  | { type: 'setPrice'; min: number | null; max: number | null }
  | { type: 'setYears'; min: number | null; max: number | null }
  | { type: 'setHasAudio'; value: boolean }
  | { type: 'setQuery'; value: string }
  | { type: 'setSort'; key: SortKey; dir?: SortDir }
  | { type: 'setShowPassed'; value: boolean }
  | { type: 'setNewSinceLastVisit'; value: boolean }
  | { type: 'setHideHeard'; value: boolean }
  /** Clears every filter and keeps the sort. */
  /** Clears every filter; `showPassed` comes back to the screen's default (Settings). */
  | { type: 'reset'; showPassed?: boolean }
  /** Replaces everything, e.g. when opening a saved Dig. */
  | { type: 'load'; filters: Filters };

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function filterReducer(state: Filters, a: FilterAction): Filters {
  switch (a.type) {
    case 'toggleStyle':
      return { ...state, styles: toggle(state.styles, a.value) };
    case 'toggleFormat':
      return { ...state, formats: toggle(state.formats, a.value) };
    case 'toggleEdition':
      return { ...state, editions: toggle(state.editions, a.value) };
    case 'toggleLabel':
      return { ...state, labels: toggle(state.labels, a.value) };
    case 'toggleCountry':
      return { ...state, countries: toggle(state.countries, a.value) };
    case 'setMinMedia':
      return { ...state, minMedia: a.value };
    case 'setMinSleeve':
      return { ...state, minSleeve: a.value };
    case 'setIncludeGenericSleeve':
      return { ...state, includeGenericSleeve: a.value };
    case 'setPrice':
      return { ...state, priceMin: a.min, priceMax: a.max };
    case 'setYears':
      return { ...state, yearMin: a.min, yearMax: a.max };
    case 'setHasAudio':
      return { ...state, hasAudio: a.value };
    case 'setQuery':
      return { ...state, query: a.value };
    case 'setSort':
      return { ...state, sortKey: a.key, sortDir: a.dir ?? defaultDir(a.key) };
    case 'setShowPassed':
      return { ...state, showPassed: a.value };
    case 'setNewSinceLastVisit':
      return { ...state, newSinceLastVisit: a.value };
    case 'setHideHeard':
      return { ...state, hideHeard: a.value };
    case 'reset':
      return {
        ...DEFAULT_FILTERS,
        sortKey: state.sortKey,
        sortDir: state.sortDir,
        showPassed: a.showPassed ?? DEFAULT_FILTERS.showPassed,
      };
    case 'load':
      return a.filters;
  }
}

/** True when a filter depends on release details (styles, year, label, country, edition, audio) a listing may not have yet. */
export function filtersNeedRelease(f: Filters): boolean {
  return (
    f.styles.length > 0 ||
    f.editions.length > 0 ||
    f.labels.length > 0 ||
    f.countries.length > 0 ||
    f.hasAudio ||
    f.yearMin !== null ||
    f.yearMax !== null
  );
}

/** The decade shortcut's year range, e.g. 1990 gives 1990 to 1999. */
export function decadeRange(startYear: number): { min: number; max: number } {
  return { min: startYear, max: startYear + 9 };
}

// ---- JSON round trip (saved Digs, FR-4.5) ----

export const FILTERS_VERSION = 1;

export function serializeFilters(f: Filters): string {
  return JSON.stringify({ v: FILTERS_VERSION, ...f });
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = (v: unknown): boolean => v === true;
const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const grade = (v: unknown): Grade | null =>
  typeof v === 'string' && (GRADES as readonly string[]).includes(v) ? (v as Grade) : null;

/** Reads a saved filter. Bad JSON, a newer version or a missing field falls back to the defaults. */
export function deserializeFilters(json: string): Filters {
  let o: Record<string, unknown>;
  try {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.v !== 'number') return DEFAULT_FILTERS;
    if (parsed.v > FILTERS_VERSION) return DEFAULT_FILTERS;
    o = parsed;
  } catch {
    return DEFAULT_FILTERS;
  }
  const sortKey = SORT_KEYS.includes(o.sortKey as SortKey) ? (o.sortKey as SortKey) : 'date';
  return {
    styles: strs(o.styles),
    formats: strs(o.formats),
    editions: strs(o.editions),
    minMedia: grade(o.minMedia),
    minSleeve: grade(o.minSleeve),
    includeGenericSleeve: bool(o.includeGenericSleeve),
    priceMin: num(o.priceMin),
    priceMax: num(o.priceMax),
    yearMin: num(o.yearMin),
    yearMax: num(o.yearMax),
    labels: strs(o.labels),
    countries: strs(o.countries),
    hasAudio: bool(o.hasAudio),
    query: typeof o.query === 'string' ? o.query : '',
    sortKey,
    sortDir: o.sortDir === 'asc' || o.sortDir === 'desc' ? o.sortDir : defaultDir(sortKey),
    showPassed: bool(o.showPassed),
    newSinceLastVisit: bool(o.newSinceLastVisit),
    hideHeard: bool(o.hideHeard),
  };
}

// ---- Descriptions ----

function money(n: number, currency: string): string {
  return `${currencySymbol(currency)}${Number.isInteger(n) ? n : n.toFixed(2)}`;
}

function yearText(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max !== null) {
    if (min % 10 === 0 && max === min + 9) return `${min}s`;
    return min === max ? `${min}` : `${min}–${max}`;
  }
  return min !== null ? `${min} or later` : `${max} or earlier`;
}

function priceText(min: number | null, max: number | null, currency: string): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return `${money(min, currency)}–${money(max, currency)}`;
  return min !== null ? `over ${money(min, currency)}` : `under ${money(max as number, currency)}`;
}

export interface ActiveChip {
  key: string;
  label: string;
  /** Dispatch this to clear the chip. */
  clear: FilterAction;
}

/** One chip per active filter, in the order they read best. Sort is not a filter and is left out. */
export function activeChips(f: Filters, currency: string): ActiveChip[] {
  const chips: ActiveChip[] = [];
  if (f.newSinceLastVisit)
    chips.push({ key: 'new', label: 'New', clear: { type: 'setNewSinceLastVisit', value: false } });
  for (const s of f.styles)
    chips.push({ key: `style:${s}`, label: s, clear: { type: 'toggleStyle', value: s } });
  for (const s of f.formats)
    chips.push({ key: `format:${s}`, label: s, clear: { type: 'toggleFormat', value: s } });
  for (const s of f.editions)
    chips.push({ key: `edition:${s}`, label: s, clear: { type: 'toggleEdition', value: s } });
  if (f.minMedia)
    chips.push({
      key: 'media',
      label: f.minMedia === 'M' ? 'Mint' : `${f.minMedia} and up`,
      clear: { type: 'setMinMedia', value: null },
    });
  if (f.minSleeve)
    chips.push({
      key: 'sleeve',
      label: `Sleeve ${f.minSleeve === 'M' ? 'M' : `${f.minSleeve} and up`}`,
      clear: { type: 'setMinSleeve', value: null },
    });
  const price = priceText(f.priceMin, f.priceMax, currency);
  if (price) chips.push({ key: 'price', label: price, clear: { type: 'setPrice', min: null, max: null } });
  const year = yearText(f.yearMin, f.yearMax);
  if (year) chips.push({ key: 'year', label: year, clear: { type: 'setYears', min: null, max: null } });
  for (const s of f.labels)
    chips.push({ key: `label:${s}`, label: s, clear: { type: 'toggleLabel', value: s } });
  for (const s of f.countries)
    chips.push({ key: `country:${s}`, label: s, clear: { type: 'toggleCountry', value: s } });
  if (f.hasAudio) chips.push({ key: 'audio', label: 'Has audio', clear: { type: 'setHasAudio', value: false } });
  if (f.hideHeard)
    chips.push({ key: 'heard', label: 'Hide heard', clear: { type: 'setHideHeard', value: false } });
  if (f.showPassed)
    chips.push({ key: 'passed', label: 'Showing passed', clear: { type: 'setShowPassed', value: false } });
  if (f.query.trim())
    chips.push({ key: 'query', label: `"${f.query.trim()}"`, clear: { type: 'setQuery', value: '' } });
  return chips;
}

export function activeFilterCount(f: Filters): number {
  return activeChips(f, 'USD').length;
}

/** A short name for a saved Dig, e.g. `Dub Techno 12" VG+ under $15`. */
export function summarizeFilters(f: Filters, currency = 'USD'): string {
  const parts: string[] = [];
  if (f.newSinceLastVisit) parts.push('New');
  if (f.styles.length) parts.push(f.styles.length <= 2 ? f.styles.join(' and ') : `${f.styles[0]} +${f.styles.length - 1}`);
  parts.push(...f.formats, ...f.editions);
  if (f.minMedia) parts.push(f.minMedia === 'M' ? 'Mint' : `${f.minMedia}`);
  if (f.minSleeve && !f.minMedia) parts.push(`${f.minSleeve} sleeve`);
  const year = yearText(f.yearMin, f.yearMax);
  if (year) parts.push(year);
  if (f.labels.length) parts.push(f.labels.length === 1 ? f.labels[0] : `${f.labels[0]} +${f.labels.length - 1}`);
  if (f.countries.length) parts.push(f.countries.join(', '));
  const price = priceText(f.priceMin, f.priceMax, currency);
  if (price) parts.push(price);
  if (f.hasAudio) parts.push('with audio');
  if (f.query.trim()) parts.push(`"${f.query.trim()}"`);
  return parts.join(' ') || 'All records';
}
