// Shared data shapes for sync, storage, filters, player and screens. Every
// module builds against these, so change them only with every user in view.

/** Discogs media grades, best first. */
export const GRADES = ['M', 'NM', 'VG+', 'VG', 'G+', 'G', 'F', 'P'] as const;
export type Grade = (typeof GRADES)[number];

/** Sleeve grades outside the M..P scale (DECISIONS: behind "Include generic or no sleeve"). */
export const SLEEVE_EXTRAS = ['Generic', 'No Cover', 'Not Graded'] as const;
export type SleeveGrade = Grade | (typeof SLEEVE_EXTRAS)[number];

/** 0 for M, 7 for P; lower is better. Null for anything off the scale. */
export function gradeRank(g: string | null | undefined): number | null {
  const i = GRADES.indexOf(g as Grade);
  return i < 0 ? null : i;
}

export interface Video {
  /** YouTube video id. */
  id: string;
  title: string;
}

export interface Label {
  name: string;
  catno: string;
}

/** Release details from Supabase get_releases (or the Discogs fallback, FR-3.3). */
export interface ReleaseInfo {
  id: number;
  year: number | null;
  country: string | null;
  /** First three labels. */
  labels: Label[];
  /** Style names (Electronic styles only), mapped from the styles table. */
  styles: string[];
  /** e.g. ["12\"", "EP", "33 ⅓ RPM", "Reissue"]. */
  formatDescriptions: string[];
  videos: Video[];
  masterId: number | null;
}

export type ListingStatus = 'for_sale' | 'sold' | 'removed' | 'unknown';

/** One copy for sale at one seller, as stored on the phone. */
export interface Listing {
  /** Discogs listing id. */
  id: number;
  /** Seller username as Discogs spells it. */
  seller: string;
  releaseId: number;
  artist: string;
  title: string;
  /** Inventory format string, e.g. 'Vinyl, 12", 33 ⅓ RPM'. */
  format: string;
  catno: string | null;
  /** Thumbnail URL from the inventory. */
  thumb: string | null;
  /** Price in the seller's currency. */
  price: number;
  /** ISO 4217, e.g. "EUR". */
  currency: string;
  mediaCondition: Grade | null;
  sleeveCondition: SleeveGrade | null;
  comments: string;
  /** When the seller listed it (ISO 8601). */
  postedAt: string;
  /** When this phone first stored it (ISO 8601); drives "New since last visit". */
  firstSeenAt: string;
  status: ListingStatus;
  /** Null until the Supabase lookup (or fallback) fills it in (FR-8.3). */
  release: ReleaseInfo | null;
  /** True once every video was found unplayable (FR-5.8). */
  noAudio: boolean;
}

export interface Seller {
  username: string;
  avatarUrl: string | null;
  /** Country from the Discogs profile's location; null until known. */
  country: string | null;
  /** Seller rating, percent. */
  rating: number | null;
  /** Electronic vinyl listings kept after sync (FR-2.2). */
  itemCount: number | null;
  /** All of the seller's for-sale listings, from the inventory's pagination. */
  totalListings: number | null;
  pinned: boolean;
  addedAt: string;
  lastSyncedAt: string | null;
  lastVisitedAt: string | null;
  /** Discogs refused pages past 100 (DECISIONS: inventory paging cap). */
  capped: boolean;
  /** Supabase lookup failed; listings are vinyl-filtered only (NFR-12). */
  limitedFiltering: boolean;
}

export type SyncState = 'idle' | 'running' | 'done' | 'cancelled' | 'error';

export interface SyncProgress {
  state: SyncState;
  pagesDone: number;
  pagesTotal: number | null;
  kept: number;
  dropped: number;
  error?: string;
}

/** One playable track in the player queue: one video of one listing. */
export interface QueueItem {
  /** `${listingId}:${videoId}`, unique within a queue. */
  key: string;
  listingId: number;
  releaseId: number;
  seller: string;
  artist: string;
  title: string;
  thumb: string | null;
  video: Video;
  /** Position of this video within its release, from 0. */
  trackIndex: number;
  trackCount: number;
  price: number;
  currency: string;
  mediaCondition: Grade | null;
  sleeveCondition: SleeveGrade | null;
}
