import { createMemoryStore } from '../../db/memoryStore';
import type { Store } from '../../db/store';
import { listing, seller } from '../../db/testing';
import { DiscogsHttpError } from '../../discogs/queue';
import type { Listing, ReleaseInfo, SyncProgress } from '../../model/types';
import type { ReleaseRow } from '../../supabase/client';
import { goneCount, isStale, needsFullPass, runSync, SyncDeps } from '../engine';
import type { InventoryPage } from '../mapping';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const MAX_ID = 1000;

const row = (id: number): ReleaseRow => ({
  id, year: 2000, country: 'DE', labels: [], styles: [1],
  format_descriptions: ['12"'], video_ids: ['v' + id], video_titles: ['x'], master_id: null,
});

const info = (id: number): ReleaseInfo => ({
  id, year: 2024, country: 'US', labels: [], styles: ['Techno'], formatDescriptions: ['12"'], videos: [], masterId: null,
});

/** A seller's inventory, newest first; ids default to ascending release ids. */
function inventory(n: number, over: (i: number) => Partial<Listing> = () => ({})): Listing[] {
  return Array.from({ length: n }, (_, i) =>
    listing(5000 - i, {
      releaseId: 100 + i,
      format: 'Vinyl, 12"',
      postedAt: new Date(NOW - i * 3600_000).toISOString(),
      ...over(i),
    }),
  );
}

interface Harness {
  deps: SyncDeps;
  store: Store;
  pageCalls: number[];
  releaseCalls: number[][];
  fallbackCalls: number[];
  inv: { listings: Listing[] };
  supabaseUp: { value: boolean };
  found: Set<number>;
  discogsReleases: Map<number, ReleaseInfo | null>;
}

function harness(listings: Listing[], opts: { pageLimit?: number; refuseAfter?: number; per?: number } = {}): Harness {
  const store = createMemoryStore();
  const inv = { listings };
  const pageCalls: number[] = [];
  const releaseCalls: number[][] = [];
  const fallbackCalls: number[] = [];
  const supabaseUp = { value: true };
  const per = opts.per ?? 100;
  const found = new Set(listings.map((l) => l.releaseId).filter((id) => id <= MAX_ID));
  const discogsReleases = new Map<number, ReleaseInfo | null>();
  const deps: SyncDeps = {
    store,
    pageLimit: opts.pageLimit,
    now: () => NOW,
    async fetchPage(_u, page): Promise<InventoryPage> {
      pageCalls.push(page);
      if (opts.refuseAfter !== undefined && page > opts.refuseAfter) throw new DiscogsHttpError(400);
      const pages = Math.max(1, Math.ceil(inv.listings.length / per));
      return {
        listings: inv.listings.slice((page - 1) * per, page * per),
        page,
        pages,
        total: inv.listings.length,
      };
    },
    async getReleases(ids) {
      releaseCalls.push(ids);
      if (!supabaseUp.value) throw new Error('down');
      return new Map(ids.filter((id) => found.has(id)).map((id) => [id, row(id)]));
    },
    async fetchRelease(id) {
      fallbackCalls.push(id);
      return discogsReleases.get(id) ?? null;
    },
    async loadMeta() {
      return { dumpDate: '2026-12-01', maxReleaseId: MAX_ID, styles: new Map([[1, 'Techno']]) };
    },
  };
  return { deps, store, pageCalls, releaseCalls, fallbackCalls, inv, supabaseUp, found, discogsReleases };
}

const run = (h: Harness, mode: 'auto' | 'full' = 'auto', signal = new AbortController().signal, events?: SyncProgress[]) =>
  runSync(h.deps, { username: 'Wax_Co', mode, signal, onProgress: (p) => events?.push(p) });

async function addSeller(h: Harness, over = {}) {
  await h.store.putSeller(seller('Wax_Co', over));
}

describe('first sync filters', () => {
  it('drops non-vinyl, drops ids the dump lacks, keeps found ones', async () => {
    const h = harness(
      inventory(6, (i) => ({
        format: i === 0 ? 'CD, Album' : 'Vinyl, 12"',
        releaseId: [100, 101, 102, 103, 104, 105][i],
      })),
    );
    h.found.delete(103); // not Electronic vinyl, and below the dump's max id
    await addSeller(h);
    const res = await run(h);
    expect(res).toMatchObject({ state: 'done', kept: 4, dropped: 2 });
    const stored = await h.store.listingsBySeller('Wax_Co');
    expect(stored.map((l) => l.releaseId).sort()).toEqual([101, 102, 104, 105]);
    expect(stored.every((l) => l.release?.styles[0] === 'Techno')).toBe(true);
    expect(h.fallbackCalls).toEqual([]);
    const s = await h.store.getSeller('Wax_Co');
    expect(s).toMatchObject({ itemCount: 4, totalListings: 6, limitedFiltering: false, capped: false });
    expect(s?.lastSyncedAt).not.toBeNull();
  });

  it('looks up release ids once and caches them', async () => {
    const h = harness(inventory(3));
    await addSeller(h);
    await run(h);
    expect(h.releaseCalls).toEqual([[100, 101, 102]]);
    h.releaseCalls.length = 0;
    await h.store.deleteListingsBySeller('Wax_Co');
    await run(h, 'full');
    expect(h.releaseCalls).toEqual([]); // all cached for this dump date
  });

  it('falls back to Discogs for ids newer than the dump, keeping only Electronic vinyl', async () => {
    const h = harness(inventory(3, (i) => ({ releaseId: [900, 1500, 1600][i] })));
    h.discogsReleases.set(1500, info(1500));
    await addSeller(h);
    const res = await run(h);
    expect(h.fallbackCalls.sort()).toEqual([1500, 1600]);
    expect(res).toMatchObject({ kept: 2, dropped: 1 });
    const ids = (await h.store.listingsBySeller('Wax_Co')).map((l) => l.releaseId).sort((a, b) => a - b);
    expect(ids).toEqual([900, 1500]);
  });

  it('shows kept items as pages arrive and reports progress', async () => {
    const h = harness(inventory(250));
    await addSeller(h);
    const events: SyncProgress[] = [];
    const counts: number[] = [];
    const orig = h.deps.fetchPage;
    h.deps.fetchPage = async (u, p, s) => {
      counts.push((await h.store.listingsBySeller('Wax_Co')).length);
      return orig(u, p, s);
    };
    const res = await run(h, 'auto', undefined, events);
    expect(counts).toEqual([0, 100, 200]);
    expect(res).toMatchObject({ state: 'done', pagesDone: 3, pagesTotal: 3, kept: 250 });
    expect(events.some((e) => e.pagesDone === 1 && e.kept === 100)).toBe(true);
  });
});

describe('cancel', () => {
  it('stops between pages, keeps what arrived and leaves the seller unsynced', async () => {
    const h = harness(inventory(300));
    await addSeller(h);
    const ac = new AbortController();
    const orig = h.deps.fetchPage;
    h.deps.fetchPage = async (u, p, s) => {
      const r = await orig(u, p, s);
      if (p === 2) ac.abort();
      return r;
    };
    const res = await run(h, 'auto', ac.signal);
    expect(res.state).toBe('cancelled');
    expect(h.pageCalls).toEqual([1, 2]);
    expect((await h.store.listingsBySeller('Wax_Co')).length).toBe(200);
    expect((await h.store.getSeller('Wax_Co'))?.lastSyncedAt).toBeNull();
    expect((await h.store.getSeller('Wax_Co'))?.itemCount).toBe(200);
  });
});

describe('item count', () => {
  it('grows while the sync runs', async () => {
    const h = harness(inventory(250));
    await addSeller(h);
    const seen: (number | null)[] = [];
    const orig = h.deps.fetchPage;
    h.deps.fetchPage = async (u, p, s) => {
      seen.push((await h.store.getSeller('Wax_Co'))?.itemCount ?? null);
      return orig(u, p, s);
    };
    await run(h);
    expect(seen).toEqual([null, 100, 200]);
  });
});

describe('resume', () => {
  it('continues a cancelled first sync from the next page and still finishes properly', async () => {
    const h = harness(inventory(300));
    await addSeller(h);
    const ac = new AbortController();
    const orig = h.deps.fetchPage;
    h.deps.fetchPage = async (u, p, s) => {
      const r = await orig(u, p, s);
      if (p === 2) ac.abort();
      return r;
    };
    await run(h, 'auto', ac.signal);
    h.deps.fetchPage = orig;
    h.pageCalls.length = 0;
    const res = await run(h);
    expect(h.pageCalls).toEqual([3]);
    expect(res).toMatchObject({ state: 'done', pagesDone: 3, pagesTotal: 3, kept: 300 }); // the count carries on past the pause
    const s = await h.store.getSeller('Wax_Co');
    expect(s).toMatchObject({ itemCount: 300, totalListings: 300 });
    // the listings from pages 1 and 2 weren't mistaken for gone ones
    expect((await h.store.listingsBySeller('Wax_Co')).every((l) => l.status === 'for_sale')).toBe(true);
    // a later refresh stops at the newest listing of the first page
    h.pageCalls.length = 0;
    await run(h);
    expect(h.pageCalls).toEqual([1]);
  });

  it('starts over once a sync has finished', async () => {
    const h = harness(inventory(150));
    await addSeller(h);
    await run(h);
    h.pageCalls.length = 0;
    await run(h, 'full');
    expect(h.pageCalls).toEqual([1, 2]);
  });
});

describe('page cap', () => {
  it('stops where Discogs refuses and flags the seller', async () => {
    const h = harness(inventory(500), { pageLimit: 3, refuseAfter: 3 });
    await addSeller(h);
    const res = await run(h);
    expect(res.state).toBe('done');
    expect(h.pageCalls).toEqual([1, 2, 3, 4]);
    const s = await h.store.getSeller('Wax_Co');
    expect(s).toMatchObject({ capped: true, itemCount: 300 });
  });

  it('treats a refusal before the limit as an error', async () => {
    const h = harness(inventory(500), { pageLimit: 3, refuseAfter: 1 });
    await addSeller(h);
    const res = await run(h);
    expect(res.state).toBe('error');
  });

  it('does not mark listings beyond the cap as gone on a full pass', async () => {
    const h = harness(inventory(500), { pageLimit: 3, refuseAfter: 3 });
    await addSeller(h);
    await run(h);
    const res = await run(h, 'full');
    expect(res.state).toBe('done');
    expect((await h.store.countListings('Wax_Co'))).toBe(300);
  });
});

describe('Supabase down', () => {
  it('keeps vinyl listings without release info and flags limited filtering', async () => {
    const h = harness(inventory(250, (i) => ({ format: i % 2 ? 'CD' : 'Vinyl, 12"' })));
    h.supabaseUp.value = false;
    await addSeller(h);
    const res = await run(h);
    expect(res).toMatchObject({ state: 'done', kept: 125, dropped: 125 });
    expect(h.releaseCalls.length).toBe(1); // gave up after the first failure
    const stored = await h.store.listingsBySeller('Wax_Co');
    expect(stored.every((l) => l.release === null)).toBe(true);
    expect((await h.store.getSeller('Wax_Co'))?.limitedFiltering).toBe(true);
  });

  it('retries the lookups on the next sync and clears the flag', async () => {
    const h = harness(inventory(10));
    h.found.delete(103);
    h.supabaseUp.value = false;
    await addSeller(h);
    await run(h);
    expect((await h.store.listingsBySeller('Wax_Co')).length).toBe(10);

    h.supabaseUp.value = true;
    await run(h);
    const stored = await h.store.listingsBySeller('Wax_Co');
    expect(stored.length).toBe(9); // 103 is not Electronic vinyl
    expect(stored.every((l) => l.release !== null)).toBe(true);
    expect((await h.store.getSeller('Wax_Co'))?.limitedFiltering).toBe(false);
  });

  it('also falls back to unfiltered when the dump metadata is unavailable', async () => {
    const h = harness(inventory(3));
    h.deps.loadMeta = async () => {
      throw new Error('offline');
    };
    await addSeller(h);
    const res = await run(h);
    expect(res.kept).toBe(3);
    expect((await h.store.getSeller('Wax_Co'))?.limitedFiltering).toBe(true);
  });
});

describe('refresh', () => {
  async function synced(n: number) {
    const h = harness(inventory(n));
    await addSeller(h);
    await run(h);
    h.pageCalls.length = 0;
    h.releaseCalls.length = 0;
    return h;
  }

  it('stops at the first stored listing', async () => {
    const h = await synced(250);
    const newer = Array.from({ length: 3 }, (_, i) =>
      listing(9000 + i, { releaseId: 400 + i, postedAt: new Date(NOW + (i + 1) * 60_000).toISOString() }),
    );
    [400, 401, 402].forEach((id) => h.found.add(id));
    h.inv.listings = [...newer, ...h.inv.listings];
    const res = await run(h);
    expect(h.pageCalls).toEqual([1]);
    expect(res).toMatchObject({ state: 'done', kept: 3 });
    expect(await h.store.countListings('Wax_Co')).toBe(253);
    expect(h.releaseCalls).toEqual([[400, 401, 402]]);
  });

  it('is done after one request when nothing changed', async () => {
    const h = await synced(250);
    const res = await run(h);
    expect(h.pageCalls).toEqual([1]);
    expect(res).toMatchObject({ state: 'done', kept: 0 });
  });

  it('also stops at an older listing that earlier syncs dropped', async () => {
    const h = harness(inventory(5, (i) => ({ format: i === 0 ? 'CD' : 'Vinyl, 12"' })));
    await addSeller(h);
    await run(h);
    h.pageCalls.length = 0;
    await run(h); // newest listing is a dropped CD that is not stored
    expect(h.pageCalls).toEqual([1]);
    expect(await h.store.countListings('Wax_Co')).toBe(4);
  });

  it('leaves a few gone listings for lazy checks', async () => {
    const h = await synced(100);
    h.inv.listings = h.inv.listings.slice(2); // 2 gone, under 5%
    h.pageCalls.length = 0;
    await run(h);
    expect(h.pageCalls).toEqual([1]);
    expect(await h.store.getKv('gone:wax_co')).toBe('2');
    expect(await h.store.countListings('Wax_Co')).toBe(100);
  });

  it('does a full pass when more than 5% is gone and marks the missing ones removed', async () => {
    const h = await synced(100);
    h.inv.listings = h.inv.listings.slice(10); // 10% gone
    await run(h);
    expect(h.pageCalls).toEqual([1, 1]); // the refresh, then the full pass
    expect(await h.store.countListings('Wax_Co')).toBe(90);
    const all = await h.store.listingsBySeller('Wax_Co');
    expect(all.filter((l) => l.status === 'removed')).toHaveLength(10);
  });

  it('full refresh picks up price edits on older listings and keeps firstSeenAt', async () => {
    const h = await synced(5);
    const before = (await h.store.getListings([5000])).get(5000)!;
    h.inv.listings = h.inv.listings.map((l) => ({ ...l, price: 99, firstSeenAt: 'later' }));
    await run(h, 'full');
    const after = (await h.store.getListings([5000])).get(5000)!;
    expect(after.price).toBe(99);
    expect(after.firstSeenAt).toBe(before.firstSeenAt);
    expect(after.release).not.toBeNull();
    expect(h.releaseCalls).toEqual([]);
  });
});

describe('refresh math', () => {
  it('computes gone listings and the 5% threshold', () => {
    expect(goneCount(1000, 3, 1000)).toBe(3);
    expect(goneCount(1000, 0, 1010)).toBe(0);
    expect(needsFullPass(1000, 50)).toBe(false);
    expect(needsFullPass(1000, 51)).toBe(true);
    expect(needsFullPass(0, 5)).toBe(false);
  });

  it('marks a seller stale after 24h', () => {
    expect(isStale(null, NOW)).toBe(true);
    expect(isStale(new Date(NOW - 23 * 3600_000).toISOString(), NOW)).toBe(false);
    expect(isStale(new Date(NOW - 25 * 3600_000).toISOString(), NOW)).toBe(true);
  });
});
