import type { Listing, ListingStatus, ReleaseInfo, Seller } from '../model/types';

export interface CrateItem {
  listingId: number;
  seller: string;
  addedAt: string;
  /** Snapshot taken when the item was crated, so it outlives the listing. */
  listing: Listing;
}

export interface PassedRelease {
  releaseId: number;
  at: string;
}

export interface HeardEntry {
  listingId: number;
  videoId: string;
  at: string;
}

export interface Dig {
  id: string;
  seller: string;
  name: string;
  /** Serialized filter state; the filter engine owns the shape. */
  filters: unknown;
  createdAt: string;
}

export interface StyleRow {
  id: number;
  name: string;
}

/**
 * Everything the app keeps on the phone. The sync engine and the hooks use
 * this interface only; `createMemoryStore` backs the tests and
 * `createSqliteStore` backs the app. All logic lives above it, not in SQL.
 */
export interface Store {
  // Sellers (FR-2.x)
  listSellers(): Promise<Seller[]>;
  getSeller(username: string): Promise<Seller | null>;
  /** Insert or replace. */
  putSeller(seller: Seller): Promise<void>;
  updateSeller(username: string, patch: Partial<Omit<Seller, 'username'>>): Promise<void>;
  setPinned(username: string, pinned: boolean): Promise<void>;
  /** Deletes the seller and its listings, never its crate items (FR-2.3). */
  removeSeller(username: string): Promise<void>;

  // Listings
  /** Insert or update; an existing row keeps its firstSeenAt. */
  upsertListings(listings: Listing[]): Promise<void>;
  getListings(ids: number[]): Promise<Map<number, Listing>>;
  listingsBySeller(username: string): Promise<Listing[]>;
  /** The same release across every synced seller. */
  listingsByRelease(releaseId: number): Promise<Listing[]>;
  listingIdsBySeller(username: string): Promise<number[]>;
  /** For-sale listings whose release lookup hasn't succeeded yet. */
  listingsWithoutRelease(username: string): Promise<Listing[]>;
  /** For-sale listings only. */
  countListings(username: string): Promise<number>;
  deleteListings(ids: number[]): Promise<void>;
  deleteListingsBySeller(username: string): Promise<void>;
  setListingStatus(ids: number[], status: ListingStatus): Promise<void>;
  setNoAudio(listingId: number, noAudio: boolean): Promise<void>;

  // Release cache (valid until the next dump date)
  getCachedReleases(ids: number[], dumpDate: string): Promise<Map<number, ReleaseInfo>>;
  putCachedReleases(releases: ReleaseInfo[], dumpDate: string): Promise<void>;

  // Styles (id to name)
  getStyles(): Promise<StyleRow[]>;
  putStyles(styles: StyleRow[]): Promise<void>;

  // Crate
  addToCrate(listing: Listing, at: string): Promise<void>;
  removeFromCrate(listingId: number): Promise<void>;
  listCrate(): Promise<CrateItem[]>;
  inCrate(listingId: number): Promise<boolean>;

  // Passed releases
  addPassed(releaseId: number, at: string): Promise<void>;
  removePassed(releaseId: number): Promise<void>;
  listPassed(): Promise<PassedRelease[]>;

  // Heard
  addHeard(listingId: number, videoId: string, at: string): Promise<void>;
  hasHeard(listingId: number, videoId: string): Promise<boolean>;
  listHeard(): Promise<HeardEntry[]>;

  // Digs
  saveDig(dig: Dig): Promise<void>;
  /** All digs, or just one seller's. Newest first. */
  listDigs(username?: string): Promise<Dig[]>;
  deleteDig(id: string): Promise<void>;

  // Key/value
  getKv(key: string): Promise<string | null>;
  setKv(key: string, value: string): Promise<void>;

  /** Sign-out (FR-1.4): everything goes. */
  clearAll(): Promise<void>;
}

export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
