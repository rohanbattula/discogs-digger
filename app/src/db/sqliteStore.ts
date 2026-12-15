import type { Listing, ListingStatus, ReleaseInfo, Seller } from '../model/types';
import { MIGRATIONS } from './schema';
import { CrateItem, Dig, HeardEntry, PassedRelease, Store, StyleRow } from './store';

/** The slice of expo-sqlite's database this store needs (and a test can fake). */
export interface SqlDb {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: unknown[]): Promise<unknown>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

/** kv rows keyed by seller: newest listing seen, gone count, first-sync cursor. */
const SELLER_KV_PREFIXES = ['head:', 'gone:', 'cursor:'];

/** Keeps bound parameters per statement well under SQLite's limit. */
const CHUNK = 400;

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
const marks = (n: number) => Array.from({ length: n }, () => '?').join(',');

export async function migrate(db: SqlDb): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version];
    version++;
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
      await db.execAsync(`PRAGMA user_version = ${version}`);
    });
  }
}

interface SellerRow {
  username: string;
  avatar_url: string | null;
  country: string | null;
  rating: number | null;
  item_count: number | null;
  total_listings: number | null;
  pinned: number;
  added_at: string;
  last_synced_at: string | null;
  last_visited_at: string | null;
  capped: number;
  limited_filtering: number;
}

const toSeller = (r: SellerRow): Seller => ({
  username: r.username,
  avatarUrl: r.avatar_url,
  country: r.country,
  rating: r.rating,
  itemCount: r.item_count,
  totalListings: r.total_listings,
  pinned: r.pinned === 1,
  addedAt: r.added_at,
  lastSyncedAt: r.last_synced_at,
  lastVisitedAt: r.last_visited_at,
  capped: r.capped === 1,
  limitedFiltering: r.limited_filtering === 1,
});

const SELLER_COLUMNS: Record<keyof Omit<Seller, 'username'>, string> = {
  avatarUrl: 'avatar_url',
  country: 'country',
  rating: 'rating',
  itemCount: 'item_count',
  totalListings: 'total_listings',
  pinned: 'pinned',
  addedAt: 'added_at',
  lastSyncedAt: 'last_synced_at',
  lastVisitedAt: 'last_visited_at',
  capped: 'capped',
  limitedFiltering: 'limited_filtering',
};

const sellerValues = (s: Seller) => [
  s.username,
  s.avatarUrl,
  s.rating,
  s.itemCount,
  s.totalListings,
  s.pinned ? 1 : 0,
  s.addedAt,
  s.lastSyncedAt,
  s.lastVisitedAt,
  s.capped ? 1 : 0,
  s.limitedFiltering ? 1 : 0,
  s.country,
];

const parseListing = (r: { data: string }) => JSON.parse(r.data) as Listing;

export function createSqliteStore(db: SqlDb): Store {
  /** Run `fn` once per chunk of `ids` and gather the rows. */
  async function inChunks<T>(ids: number[], fn: (part: number[]) => Promise<T[]>): Promise<T[]> {
    const out: T[] = [];
    for (const part of chunks(ids)) out.push(...(await fn(part)));
    return out;
  }

  return {
    async listSellers() {
      return (await db.getAllAsync<SellerRow>('SELECT * FROM sellers')).map(toSeller);
    },
    async getSeller(u) {
      const r = await db.getFirstAsync<SellerRow>('SELECT * FROM sellers WHERE username = ?', [u]);
      return r ? toSeller(r) : null;
    },
    async putSeller(s) {
      await db.runAsync(
        `INSERT OR REPLACE INTO sellers (username, avatar_url, rating, item_count, total_listings, pinned,
           added_at, last_synced_at, last_visited_at, capped, limited_filtering, country)
         VALUES (${marks(12)})`,
        sellerValues(s),
      );
    },
    async updateSeller(u, patch) {
      const entries = Object.entries(patch).filter(([k]) => k in SELLER_COLUMNS) as [
        keyof typeof SELLER_COLUMNS,
        unknown,
      ][];
      if (entries.length === 0) return;
      const sets = entries.map(([k]) => `${SELLER_COLUMNS[k]} = ?`).join(', ');
      const values = entries.map(([, v]) => (typeof v === 'boolean' ? (v ? 1 : 0) : v));
      await db.runAsync(`UPDATE sellers SET ${sets} WHERE username = ?`, [...values, u]);
    },
    async setPinned(u, pinned) {
      await db.runAsync('UPDATE sellers SET pinned = ? WHERE username = ?', [pinned ? 1 : 0, u]);
    },
    async removeSeller(u) {
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM listings WHERE seller = ?', [u]);
        await db.runAsync('DELETE FROM sellers WHERE username = ?', [u]);
        // The sync's bookkeeping for this seller goes with it.
        await db.runAsync('DELETE FROM kv WHERE key IN (?, ?, ?)', SELLER_KV_PREFIXES.map((p) => p + u.toLowerCase()));
      });
    },

    async upsertListings(ls) {
      for (const part of chunks(ls, 100)) {
        await db.withTransactionAsync(async () => {
          for (const l of part) {
            // An existing row keeps its first-seen time.
            const old = await db.getFirstAsync<{ data: string }>('SELECT data FROM listings WHERE id = ?', [l.id]);
            const row = old ? { ...l, firstSeenAt: parseListing(old).firstSeenAt } : l;
            await db.runAsync(
              `INSERT OR REPLACE INTO listings (id, seller, release_id, status, has_release, data)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [row.id, row.seller, row.releaseId, row.status, row.release ? 1 : 0, JSON.stringify(row)],
            );
          }
        });
      }
    },
    async getListings(ids) {
      const rows = await inChunks(ids, (part) =>
        db.getAllAsync<{ data: string }>(`SELECT data FROM listings WHERE id IN (${marks(part.length)})`, part),
      );
      return new Map(rows.map((r) => parseListing(r)).map((l) => [l.id, l]));
    },
    async listingsBySeller(u) {
      return (await db.getAllAsync<{ data: string }>('SELECT data FROM listings WHERE seller = ?', [u])).map(parseListing);
    },
    async listingsByRelease(releaseId) {
      return (
        await db.getAllAsync<{ data: string }>('SELECT data FROM listings WHERE release_id = ?', [releaseId])
      ).map(parseListing);
    },
    async listingIdsBySeller(u) {
      return (await db.getAllAsync<{ id: number }>('SELECT id FROM listings WHERE seller = ?', [u])).map((r) => r.id);
    },
    async listingsWithoutRelease(u) {
      return (
        await db.getAllAsync<{ data: string }>(
          "SELECT data FROM listings WHERE seller = ? AND status = 'for_sale' AND has_release = 0",
          [u],
        )
      ).map(parseListing);
    },
    async countListings(u) {
      const r = await db.getFirstAsync<{ n: number }>(
        "SELECT COUNT(*) AS n FROM listings WHERE seller = ? AND status = 'for_sale'",
        [u],
      );
      return r?.n ?? 0;
    },
    async deleteListings(ids) {
      for (const part of chunks(ids)) {
        await db.runAsync(`DELETE FROM listings WHERE id IN (${marks(part.length)})`, part);
      }
    },
    async deleteListingsBySeller(u) {
      await db.runAsync('DELETE FROM listings WHERE seller = ?', [u]);
    },
    async setListingStatus(ids, status: ListingStatus) {
      for (const part of chunks(ids)) {
        await db.runAsync(
          `UPDATE listings SET status = ?, data = json_set(data, '$.status', ?) WHERE id IN (${marks(part.length)})`,
          [status, status, ...part],
        );
      }
    },
    async setNoAudio(id, noAudio) {
      await db.runAsync("UPDATE listings SET data = json_set(data, '$.noAudio', json(?)) WHERE id = ?", [
        noAudio ? 'true' : 'false',
        id,
      ]);
    },

    async getCachedReleases(ids, dumpDate) {
      const rows = await inChunks(ids, (part) =>
        db.getAllAsync<{ data: string }>(
          `SELECT data FROM release_cache WHERE dump_date = ? AND release_id IN (${marks(part.length)})`,
          [dumpDate, ...part],
        ),
      );
      const infos = rows.map((r) => JSON.parse(r.data) as ReleaseInfo);
      return new Map(infos.map((i) => [i.id, i]));
    },
    async putCachedReleases(rs, dumpDate) {
      for (const part of chunks(rs, 100)) {
        await db.withTransactionAsync(async () => {
          for (const info of part) {
            await db.runAsync('INSERT OR REPLACE INTO release_cache (release_id, dump_date, data) VALUES (?, ?, ?)', [
              info.id,
              dumpDate,
              JSON.stringify(info),
            ]);
          }
        });
      }
    },

    async getStyles() {
      return db.getAllAsync<StyleRow>('SELECT id, name FROM styles ORDER BY id');
    },
    async putStyles(styles) {
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM styles');
        for (const s of styles) await db.runAsync('INSERT INTO styles (id, name) VALUES (?, ?)', [s.id, s.name]);
      });
    },

    async addToCrate(l, at) {
      await db.runAsync(
        'INSERT OR REPLACE INTO crate (listing_id, seller, added_at, snapshot) VALUES (?, ?, ?, ?)',
        [l.id, l.seller, at, JSON.stringify(l)],
      );
    },
    async removeFromCrate(id) {
      await db.runAsync('DELETE FROM crate WHERE listing_id = ?', [id]);
    },
    async listCrate() {
      const rows = await db.getAllAsync<{ listing_id: number; seller: string; added_at: string; snapshot: string }>(
        'SELECT * FROM crate ORDER BY added_at DESC',
      );
      return rows.map(
        (r): CrateItem => ({
          listingId: r.listing_id,
          seller: r.seller,
          addedAt: r.added_at,
          listing: JSON.parse(r.snapshot) as Listing,
        }),
      );
    },
    async inCrate(id) {
      return (await db.getFirstAsync('SELECT 1 AS x FROM crate WHERE listing_id = ?', [id])) !== null;
    },

    async addPassed(releaseId, at) {
      await db.runAsync('INSERT OR REPLACE INTO passed_releases (release_id, at) VALUES (?, ?)', [releaseId, at]);
    },
    async removePassed(releaseId) {
      await db.runAsync('DELETE FROM passed_releases WHERE release_id = ?', [releaseId]);
    },
    async listPassed() {
      const rows = await db.getAllAsync<{ release_id: number; at: string }>('SELECT * FROM passed_releases');
      return rows.map((r): PassedRelease => ({ releaseId: r.release_id, at: r.at }));
    },

    async addHeard(listingId, videoId, at) {
      await db.runAsync('INSERT OR REPLACE INTO heard (listing_id, video_id, at) VALUES (?, ?, ?)', [
        listingId,
        videoId,
        at,
      ]);
    },
    async hasHeard(listingId, videoId) {
      return (
        (await db.getFirstAsync('SELECT 1 AS x FROM heard WHERE listing_id = ? AND video_id = ?', [
          listingId,
          videoId,
        ])) !== null
      );
    },
    async listHeard() {
      const rows = await db.getAllAsync<{ listing_id: number; video_id: string; at: string }>('SELECT * FROM heard');
      return rows.map((r): HeardEntry => ({ listingId: r.listing_id, videoId: r.video_id, at: r.at }));
    },

    async saveDig(d) {
      await db.runAsync('INSERT OR REPLACE INTO digs (id, seller, name, filters, created_at) VALUES (?, ?, ?, ?, ?)', [
        d.id,
        d.seller,
        d.name,
        JSON.stringify(d.filters ?? null),
        d.createdAt,
      ]);
    },
    async listDigs(u) {
      const rows = await db.getAllAsync<{ id: string; seller: string; name: string; filters: string; created_at: string }>(
        u ? 'SELECT * FROM digs WHERE seller = ? ORDER BY created_at DESC' : 'SELECT * FROM digs ORDER BY created_at DESC',
        u ? [u] : [],
      );
      return rows.map(
        (r): Dig => ({
          id: r.id,
          seller: r.seller,
          name: r.name,
          filters: JSON.parse(r.filters),
          createdAt: r.created_at,
        }),
      );
    },
    async deleteDig(id) {
      await db.runAsync('DELETE FROM digs WHERE id = ?', [id]);
    },

    async getKv(key) {
      const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key]);
      return r?.value ?? null;
    },
    async setKv(key, value) {
      await db.runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [key, value]);
    },

    async clearAll() {
      await db.withTransactionAsync(async () => {
        for (const t of ['sellers', 'listings', 'release_cache', 'styles', 'crate', 'passed_releases', 'heard', 'digs', 'kv']) {
          await db.runAsync(`DELETE FROM ${t}`);
        }
      });
    },
  };
}
