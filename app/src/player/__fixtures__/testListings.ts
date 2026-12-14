import type { Listing, QueueItem } from '../../model/types';

export function listing(id: number, videoIds: string[], extra: Partial<Listing> = {}): Listing {
  return {
    id,
    seller: 's',
    releaseId: id * 10,
    artist: `Artist ${id}`,
    title: `Title ${id}`,
    format: 'Vinyl, 12"',
    catno: null,
    thumb: null,
    price: 10,
    currency: 'EUR',
    mediaCondition: 'VG+',
    sleeveCondition: 'VG+',
    comments: '',
    postedAt: '2026-01-01T00:00:00Z',
    firstSeenAt: '2026-01-01T00:00:00Z',
    status: 'for_sale',
    release: {
      id: id * 10,
      year: 2000,
      country: null,
      labels: [],
      styles: [],
      formatDescriptions: [],
      videos: videoIds.map((v) => ({ id: v, title: v })),
      masterId: null,
    },
    noAudio: false,
    ...extra,
  };
}

export const keys = (items: QueueItem[]) => items.map((i) => i.key);

/** Deterministic rng cycling through the given values. */
export function seq(...vals: number[]) {
  let i = 0;
  return () => vals[i++ % vals.length];
}
