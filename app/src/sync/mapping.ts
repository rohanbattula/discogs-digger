import type { Grade, Listing, ListingStatus, ReleaseInfo, SleeveGrade, Video } from '../model/types';
import type { ReleaseRow } from '../supabase/client';

const GRADE_BY_NAME: Record<string, Grade> = {
  'mint (m)': 'M',
  'near mint (nm or m-)': 'NM',
  'very good plus (vg+)': 'VG+',
  'very good (vg)': 'VG',
  'good plus (g+)': 'G+',
  'good (g)': 'G',
  'fair (f)': 'F',
  'poor (p)': 'P',
};
const SHORT_GRADES = new Set<string>(['M', 'NM', 'VG+', 'VG', 'G+', 'G', 'F', 'P']);
const SLEEVE_EXTRAS: Record<string, SleeveGrade> = {
  generic: 'Generic',
  'no cover': 'No Cover',
  'not graded': 'Not Graded',
};

/** Discogs' long grade names to the short ones; null for anything unknown. */
export function parseGrade(name: unknown): Grade | null {
  if (typeof name !== 'string') return null;
  const t = name.trim();
  if (SHORT_GRADES.has(t)) return t as Grade;
  return GRADE_BY_NAME[t.toLowerCase()] ?? null;
}

export function parseSleeveGrade(name: unknown): SleeveGrade | null {
  if (typeof name !== 'string') return null;
  return parseGrade(name) ?? SLEEVE_EXTRAS[name.trim().toLowerCase()] ?? null;
}

// A vinyl size or type, optionally with a quantity: 12", 2x12", 7", LP, 2xLP, Vinyl, Lathe Cut.
const VINYL_TOKEN = /^(\d+\s*x\s*)?(\d{1,2}"|lp|vinyl|lathe cut|flexi-disc)$/i;

/**
 * FR-3.2: coarse first filter on the inventory's abbreviated format string, e.g. '12", EP, RE',
 * '2xLP, Album' or 'LP, Album + CD, Album' (items in a set are joined with "+"). It never names
 * "Vinyl"; the size or LP token does. Supabase (Electronic + Vinyl) makes the final call.
 */
export function isVinylFormat(format: string | null | undefined): boolean {
  if (!format) return false;
  return format
    .split('+')
    .some((item) => item.split(',').some((token) => VINYL_TOKEN.test(token.trim())));
}

export function listingStatusFromDiscogs(status: unknown): ListingStatus {
  switch (typeof status === 'string' ? status.toLowerCase() : '') {
    case 'for sale':
      return 'for_sale';
    case 'sold':
      return 'sold';
    case 'deleted':
    case 'expired':
    case 'draft':
    case 'suspended':
      return 'removed';
    default:
      return 'unknown';
  }
}

interface InventoryListingJson {
  id: number;
  status?: string;
  condition?: string;
  sleeve_condition?: string;
  comments?: string;
  posted?: string;
  price?: { value?: number; currency?: string };
  release?: {
    id: number;
    artist?: string;
    title?: string;
    format?: string;
    description?: string;
    catalog_number?: string;
    thumbnail?: string;
  };
}

export interface InventoryPageJson {
  pagination?: { page?: number; pages?: number; items?: number };
  listings?: InventoryListingJson[];
}

export interface InventoryPage {
  listings: Listing[];
  page: number;
  pages: number;
  /** The seller's total for-sale listings. */
  total: number;
}

/** Maps one inventory page to Listings (release left null; the sync fills it in). */
export function mapInventoryPage(json: InventoryPageJson, seller: string, nowIso: string): InventoryPage {
  const listings: Listing[] = [];
  for (const l of json.listings ?? []) {
    if (!l.release) continue;
    listings.push({
      id: l.id,
      seller,
      releaseId: l.release.id,
      artist: l.release.artist ?? '',
      title: l.release.title ?? '',
      format: l.release.format ?? '',
      catno: l.release.catalog_number || null,
      thumb: l.release.thumbnail || null,
      price: l.price?.value ?? 0,
      currency: l.price?.currency ?? 'USD',
      mediaCondition: parseGrade(l.condition),
      sleeveCondition: parseSleeveGrade(l.sleeve_condition),
      comments: l.comments ?? '',
      postedAt: l.posted ?? nowIso,
      firstSeenAt: nowIso,
      status: l.status ? listingStatusFromDiscogs(l.status) : 'for_sale',
      release: null,
      noAudio: false,
    });
  }
  return {
    listings,
    page: json.pagination?.page ?? 1,
    pages: json.pagination?.pages ?? 1,
    total: json.pagination?.items ?? listings.length,
  };
}

/** Supabase get_releases row to ReleaseInfo; style ids map to names (unknown ids are dropped). */
export function releaseFromRow(row: ReleaseRow, styles: ReadonlyMap<number, string>): ReleaseInfo {
  const videos: Video[] = [];
  row.video_ids.forEach((id, i) => videos.push({ id, title: row.video_titles[i] ?? '' }));
  return {
    id: row.id,
    year: row.year,
    country: row.country,
    labels: (row.labels ?? []).slice(0, 3),
    styles: row.styles.map((id) => styles.get(id)).filter((n): n is string => !!n),
    formatDescriptions: row.format_descriptions ?? [],
    videos,
    masterId: row.master_id,
  };
}

const YOUTUBE_ID = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/)|youtu\.be\/)([\w-]{11})/;

export interface DiscogsReleaseJson {
  id: number;
  year?: number;
  country?: string;
  genres?: string[];
  styles?: string[];
  formats?: { name?: string; descriptions?: string[] }[];
  labels?: { name?: string; catno?: string }[];
  videos?: { uri?: string; title?: string }[];
  master_id?: number;
}

/** Styles the owner left out of the catalog; a release whose styles are all in this list is dropped. */
export const EXCLUDED_STYLES: readonly string[] = [
  'Hard Trance',
  'Psy-Trance',
  'Goa Trance',
  'Euro Trance',
  'Pop Rock',
  'Indie Rock',
  'Alternative Rock',
  'Europop',
  'Soundtrack',
  'Schlager',
  'Darkwave',
  'Hardcore',
  'Hard House',
  'Gabber',
  'Happy Hardcore',
  'Hardstyle',
  'Jumpstyle',
  'Speedcore',
  'Synth-pop',
  'New Wave',
];

const EXCLUDED = new Set(EXCLUDED_STYLES.map((s) => s.toLowerCase()));

/** True when the release has styles and every one of them is excluded. No styles: kept. */
export function allStylesExcluded(styles: readonly string[]): boolean {
  return styles.length > 0 && styles.every((s) => EXCLUDED.has(s.toLowerCase()));
}

/**
 * The FR-3.3 fallback: map a Discogs release and apply the same Electronic +
 * Vinyl check as the dump. Null when it fails the check. When `styleNames` is
 * given, only those (the Electronic styles) are kept.
 */
export function releaseFromDiscogs(
  json: DiscogsReleaseJson,
  styleNames?: ReadonlySet<string>,
): ReleaseInfo | null {
  const electronic = (json.genres ?? []).some((g) => g.toLowerCase() === 'electronic');
  const vinyl = (json.formats ?? []).filter((f) => f.name?.toLowerCase() === 'vinyl');
  if (!electronic || vinyl.length === 0) return null;
  if (allStylesExcluded(json.styles ?? [])) return null;

  const videos: Video[] = [];
  for (const v of json.videos ?? []) {
    const m = v.uri ? YOUTUBE_ID.exec(v.uri) : null;
    if (m) videos.push({ id: m[1], title: v.title ?? '' });
  }
  const styles = (json.styles ?? []).filter((s) => !styleNames || styleNames.size === 0 || styleNames.has(s));
  return {
    id: json.id,
    year: json.year || null,
    country: json.country ?? null,
    labels: (json.labels ?? []).slice(0, 3).map((l) => ({ name: l.name ?? '', catno: l.catno ?? '' })),
    styles,
    formatDescriptions: vinyl.flatMap((f) => f.descriptions ?? []),
    videos,
    masterId: json.master_id || null,
  };
}
