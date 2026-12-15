import type { Listing, Seller } from '../model/types';

// Fixtures for tests.
export const listing = (id: number, over: Partial<Listing> = {}): Listing => ({
  id,
  seller: 'Wax_Co',
  releaseId: id * 10,
  artist: 'Artist',
  title: `Title ${id}`,
  format: 'Vinyl, 12"',
  catno: 'CAT1',
  thumb: null,
  price: 12.5,
  currency: 'EUR',
  mediaCondition: 'NM',
  sleeveCondition: 'VG+',
  comments: '',
  postedAt: '2026-01-01T00:00:00-08:00',
  firstSeenAt: '2026-12-01T00:00:00Z',
  status: 'for_sale',
  release: null,
  noAudio: false,
  ...over,
});

export const seller = (username: string, over: Partial<Seller> = {}): Seller => ({
  username,
  avatarUrl: null,
  country: null,
  rating: 99.5,
  itemCount: null,
  totalListings: null,
  pinned: false,
  addedAt: '2026-12-01T00:00:00Z',
  lastSyncedAt: null,
  lastVisitedAt: null,
  capped: false,
  limitedFiltering: false,
  ...over,
});
