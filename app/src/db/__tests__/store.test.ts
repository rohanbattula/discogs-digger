import { DatabaseSync } from 'node:sqlite';

import type { Listing, ReleaseInfo } from '../../model/types';
import { createMemoryStore } from '../memoryStore';
import { observeStore } from '../observable';
import { createSqliteStore, migrate, SqlDb } from '../sqliteStore';
import type { Store } from '../store';
import { listing, seller } from '../testing';

/** Real SQLite (node:sqlite) behind the same SqlDb shape expo-sqlite has. */
function nodeDb(): SqlDb {
  const db = new DatabaseSync(':memory:');
  const bind = (p?: unknown[]) => (p ?? []) as never[];
  return {
    async execAsync(sql) {
      db.exec(sql);
    },
    async runAsync(sql, p) {
      return db.prepare(sql).run(...bind(p));
    },
    async getAllAsync<T>(sql: string, p?: unknown[]) {
      return db.prepare(sql).all(...bind(p)) as T[];
    },
    async getFirstAsync<T>(sql: string, p?: unknown[]) {
      return (db.prepare(sql).get(...bind(p)) as T | undefined) ?? null;
    },
    async withTransactionAsync(task) {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

const info = (id: number): ReleaseInfo => ({
  id,
  year: 2001,
  country: 'DE',
  labels: [{ name: 'L', catno: 'C' }],
  styles: ['Techno'],
  formatDescriptions: ['12"'],
  videos: [{ id: 'abc', title: 'A1' }],
  masterId: null,
});

const factories: [string, () => Promise<Store>][] = [
  ['memory', async () => createMemoryStore()],
  [
    'sqlite',
    async () => {
      const db = nodeDb();
      await migrate(db);
      await migrate(db); // idempotent
      return createSqliteStore(db);
    },
  ],
];

describe.each(factories)('%s store', (_name, make) => {
  let s: Store;
  beforeEach(async () => {
    s = await make();
  });

  it('round-trips sellers and updates fields', async () => {
    await s.putSeller(seller('Wax_Co', { avatarUrl: 'http://a' }));
    await s.updateSeller('wax_co', { itemCount: 7, capped: true, lastSyncedAt: '2026-12-02T00:00:00Z' });
    await s.setPinned('Wax_Co', true);
    expect(await s.getSeller('WAX_CO')).toMatchObject({
      username: 'Wax_Co',
      avatarUrl: 'http://a',
      itemCount: 7,
      capped: true,
      pinned: true,
      limitedFiltering: false,
      lastSyncedAt: '2026-12-02T00:00:00Z',
    });
    expect(await s.listSellers()).toHaveLength(1);
  });

  it('upserts listings keeping firstSeenAt, and reads them by seller and release', async () => {
    await s.upsertListings([listing(1), listing(2, { releaseId: 10 })]);
    await s.upsertListings([listing(1, { price: 9, firstSeenAt: '2027-01-01T00:00:00Z' })]);
    const got = (await s.getListings([1, 2, 3])) as Map<number, Listing>;
    expect([...got.keys()].sort()).toEqual([1, 2]);
    expect(got.get(1)).toMatchObject({ price: 9, firstSeenAt: '2026-12-01T00:00:00Z' });
    expect(await s.listingsBySeller('wax_co')).toHaveLength(2);
    expect((await s.listingsByRelease(10)).map((l) => l.id).sort()).toEqual([1, 2]);
    expect((await s.listingIdsBySeller('Wax_Co')).sort()).toEqual([1, 2]);
  });

  it('tracks status, noAudio and missing release info', async () => {
    await s.upsertListings([listing(1), listing(2, { release: info(20) }), listing(3)]);
    await s.setListingStatus([3], 'sold');
    await s.setNoAudio(1, true);
    expect(await s.countListings('Wax_Co')).toBe(2);
    expect((await s.listingsWithoutRelease('Wax_Co')).map((l) => l.id)).toEqual([1]);
    const got = await s.getListings([1, 3]);
    expect(got.get(1)?.noAudio).toBe(true);
    expect(got.get(3)?.status).toBe('sold');
    await s.deleteListings([1]);
    expect(await s.listingIdsBySeller('Wax_Co')).toHaveLength(2);
  });

  it('removing a seller deletes its listings but not its crate items', async () => {
    await s.putSeller(seller('Wax_Co'));
    await s.putSeller(seller('Other'));
    await s.upsertListings([listing(1), listing(2, { seller: 'Other' })]);
    await s.addToCrate(listing(1), '2026-12-03T00:00:00Z');
    for (const k of ['head:wax_co', 'gone:wax_co', 'cursor:wax_co', 'head:other']) await s.setKv(k, '1');
    await s.removeSeller('Wax_Co');
    expect(await s.getKv('head:wax_co')).toBeNull();
    expect(await s.getKv('gone:wax_co')).toBeNull();
    expect(await s.getKv('cursor:wax_co')).toBeNull();
    expect(await s.getKv('head:other')).toBe('1');
    expect(await s.getSeller('Wax_Co')).toBeNull();
    expect(await s.listingsBySeller('Wax_Co')).toEqual([]);
    expect(await s.listingsBySeller('Other')).toHaveLength(1);
    expect((await s.listCrate()).map((c) => c.listingId)).toEqual([1]);
    expect((await s.listCrate())[0].listing.title).toBe('Title 1');
  });

  it('caches releases per dump date', async () => {
    await s.putCachedReleases([info(5), info(6)], '2026-12-01');
    expect([...(await s.getCachedReleases([5, 6, 7], '2026-12-01')).keys()].sort()).toEqual([5, 6]);
    expect((await s.getCachedReleases([5], '2027-01-01')).size).toBe(0);
  });

  it('stores styles, crate, passed, heard, digs and kv', async () => {
    await s.putStyles([{ id: 1, name: 'Techno' }]);
    expect(await s.getStyles()).toEqual([{ id: 1, name: 'Techno' }]);

    await s.addToCrate(listing(1), '2026-12-01T00:00:00Z');
    await s.addToCrate(listing(2), '2026-12-02T00:00:00Z');
    expect((await s.listCrate()).map((c) => c.listingId)).toEqual([2, 1]);
    expect(await s.inCrate(1)).toBe(true);
    await s.removeFromCrate(1);
    expect(await s.inCrate(1)).toBe(false);

    await s.addPassed(50, 'a');
    await s.addPassed(51, 'b');
    await s.removePassed(50);
    expect(await s.listPassed()).toEqual([{ releaseId: 51, at: 'b' }]);

    await s.addHeard(1, 'vid', 'a');
    expect(await s.hasHeard(1, 'vid')).toBe(true);
    expect(await s.hasHeard(1, 'other')).toBe(false);
    expect(await s.listHeard()).toHaveLength(1);

    await s.saveDig({ id: 'd1', seller: 'Wax_Co', name: 'Deep', filters: { styles: ['Techno'] }, createdAt: '2026-12-01' });
    await s.saveDig({ id: 'd2', seller: 'Other', name: 'X', filters: null, createdAt: '2026-12-02' });
    expect((await s.listDigs()).map((d) => d.id)).toEqual(['d2', 'd1']);
    expect((await s.listDigs('wax_co'))[0].filters).toEqual({ styles: ['Techno'] });
    await s.deleteDig('d1');
    expect(await s.listDigs('Wax_Co')).toEqual([]);

    expect(await s.getKv('k')).toBeNull();
    await s.setKv('k', 'v1');
    await s.setKv('k', 'v2');
    expect(await s.getKv('k')).toBe('v2');
  });

  it('clearAll empties every table', async () => {
    await s.putSeller(seller('Wax_Co'));
    await s.upsertListings([listing(1)]);
    await s.addToCrate(listing(1), 'a');
    await s.addPassed(1, 'a');
    await s.addHeard(1, 'v', 'a');
    await s.saveDig({ id: 'd', seller: 'Wax_Co', name: 'n', filters: {}, createdAt: 'a' });
    await s.setKv('k', 'v');
    await s.putStyles([{ id: 1, name: 'x' }]);
    await s.putCachedReleases([info(1)], 'd');
    await s.clearAll();
    expect(await s.listSellers()).toEqual([]);
    expect((await s.getListings([1])).size).toBe(0);
    expect(await s.listCrate()).toEqual([]);
    expect(await s.listPassed()).toEqual([]);
    expect(await s.listHeard()).toEqual([]);
    expect(await s.listDigs()).toEqual([]);
    expect(await s.getKv('k')).toBeNull();
    expect(await s.getStyles()).toEqual([]);
    expect((await s.getCachedReleases([1], 'd')).size).toBe(0);
  });

  it('notifies subscribers after writes', async () => {
    const o = observeStore(s);
    const calls: string[] = [];
    o.subscribe('crate', () => calls.push('crate'));
    o.subscribe('listings', () => calls.push('listings'));
    await o.addToCrate(listing(1), 'a');
    await o.upsertListings([listing(1)]);
    await o.listCrate();
    expect(calls).toEqual(['crate', 'listings']);
  });
});
