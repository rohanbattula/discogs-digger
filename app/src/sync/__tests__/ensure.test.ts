import { createMemoryStore } from '../../db/memoryStore';
import { listing } from '../../db/testing';
import { AbortError } from '../../discogs/queue';
import type { ReleaseInfo } from '../../model/types';
import { FillerDeps, ReleaseFiller } from '../ensure';

const info = (id: number): ReleaseInfo => ({
  id, year: 2020, country: 'DE', labels: [], styles: ['Techno'], formatDescriptions: ['12"'],
  videos: [{ id: 'v' + id, title: 't' }], masterId: null,
});

function setup(electronic: (id: number) => boolean = () => true) {
  const store = createMemoryStore();
  const calls: { id: number; priority: number }[] = [];
  const gates = new Map<number, () => void>();
  const deps: FillerDeps = {
    store,
    now: () => 0,
    loadMeta: async () => ({ dumpDate: '2026-12-01', styleNames: new Set(['Techno']) }),
    fetchRelease: (id, signal, priority) => {
      calls.push({ id, priority });
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new AbortError()));
        gates.set(id, () => resolve(electronic(id) ? info(id) : null));
      });
    },
  };
  const release = (id: number) => {
    gates.get(id)?.();
    gates.delete(id);
  };
  return { store, filler: new ReleaseFiller(deps), calls, release };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('ReleaseFiller', () => {
  it('asks once per release however many listings share it, and fills all of them', async () => {
    const { store, filler, calls, release } = setup();
    await store.upsertListings([listing(1, { releaseId: 7, release: null }), listing(2, { releaseId: 7, release: null })]);
    const p = Promise.all([filler.ensure([1, 2]), filler.ensure([2])]);
    await settle();
    expect(calls).toHaveLength(1);
    release(7);
    await p;
    const got = await store.getListings([1, 2]);
    expect(got.get(1)?.release?.id).toBe(7);
    expect(got.get(2)?.release?.videos).toHaveLength(1);
  });

  it('deletes listings whose release is not Electronic vinyl', async () => {
    const { store, filler, release } = setup(() => false);
    await store.upsertListings([listing(1, { releaseId: 7, release: null })]);
    const p = filler.ensure([1], 'play');
    await settle();
    release(7);
    await p;
    expect((await store.getListings([1])).size).toBe(0);
  });

  it('skips listings that already have a release', async () => {
    const { store, filler, calls } = setup();
    await store.upsertListings([listing(1, { releaseId: 7, release: info(7) })]);
    await filler.ensure([1]);
    expect(calls).toHaveLength(0);
  });

  it('upgrades a visible request to play without losing the first caller', async () => {
    const { store, filler, calls, release } = setup();
    await store.upsertListings([listing(1, { releaseId: 7, release: null })]);
    const a = filler.ensure([1], 'visible');
    await settle();
    const b = filler.ensure([1], 'play');
    await settle();
    expect(calls.map((c) => c.priority)).toEqual([1, 2]);
    release(7);
    await Promise.all([a, b]);
    expect((await store.getListings([1])).get(1)?.release).not.toBeNull();
  });

  it('drops visible requests the same caller no longer shows', async () => {
    const { store, filler, calls } = setup();
    await store.upsertListings([listing(1, { releaseId: 7, release: null }), listing(2, { releaseId: 8, release: null })]);
    const me = {};
    const first = filler.ensure([1], 'visible', me);
    await settle();
    const second = filler.ensure([2], 'visible', me);
    await settle();
    await first; // aborted, settles without throwing
    expect(calls.map((c) => c.id)).toEqual([7, 8]);
    expect((await store.getListings([1])).get(1)?.release).toBeNull();
    filler.release(me);
    await second;
  });

  it('settles quietly when Discogs fails', async () => {
    const store = createMemoryStore();
    await store.upsertListings([listing(1, { releaseId: 7, release: null })]);
    const filler = new ReleaseFiller({
      store, now: () => 0,
      loadMeta: async () => { throw new Error('down'); },
      fetchRelease: async () => { throw new Error('offline'); },
    });
    await expect(filler.ensure([1])).resolves.toBeUndefined();
    expect((await store.getListings([1])).get(1)?.release).toBeNull();
  });
});

describe('ReleaseFiller.resolveFromCatalog', () => {
  it('fills listings the catalog knows, drops older unknown ones, leaves newer ones for Discogs', async () => {
    const store = createMemoryStore();
    const row = { id: 5, year: 2001, country: 'UK', labels: [{ name: 'Palette', catno: 'PAL-1' }], styles: [1], format_descriptions: ['12"'], video_ids: [], video_titles: [], master_id: null };
    const filler = new ReleaseFiller({
      store,
      now: () => 0,
      fetchRelease: async () => null,
      getReleases: async (ids) => new Map(ids.filter((i) => i === 5).map((i) => [i, row as never])),
      loadMeta: async () => ({ dumpDate: '2026-12-01', styleNames: new Set(['Techno']), maxReleaseId: 100, styles: new Map([[1, 'Techno']]) }),
    });
    const seller = (await store.listSellers())[0]?.username ?? 'x';
    await store.upsertListings([
      listing(1, { releaseId: 5, release: null }),
      listing(2, { releaseId: 50, release: null }),
      listing(3, { releaseId: 500, release: null }),
    ]);
    const u = (await store.getListings([1])).get(1)!.seller;
    expect(seller).toBeDefined();
    await filler.resolveFromCatalog(u);
    const got = await store.getListings([1, 2, 3]);
    expect(got.get(1)?.release?.styles).toEqual(['Techno']);
    expect(got.has(2)).toBe(false);
    expect(got.get(3)?.release).toBeNull();
    expect(filler.isBusy()).toBe(false);
  });
});
