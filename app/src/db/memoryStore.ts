import type { Listing, ListingStatus, ReleaseInfo, Seller } from '../model/types';
import { CrateItem, Dig, HeardEntry, PassedRelease, Store, StyleRow } from './store';

const key = (name: string) => name.toLowerCase();
const clone = <T>(v: T): T => structuredClone(v);

/** In-memory Store for tests; behaves like the SQLite one. */
export function createMemoryStore(): Store {
  const sellers = new Map<string, Seller>();
  const listings = new Map<number, Listing>();
  const releases = new Map<number, { info: ReleaseInfo; dumpDate: string }>();
  let styles: StyleRow[] = [];
  const crate = new Map<number, CrateItem>();
  const passed = new Map<number, PassedRelease>();
  const heard = new Map<string, HeardEntry>();
  const digs = new Map<string, Dig>();
  const kv = new Map<string, string>();

  const ofSeller = (u: string) => [...listings.values()].filter((l) => key(l.seller) === key(u));

  return {
    async listSellers() {
      return [...sellers.values()].map(clone);
    },
    async getSeller(u) {
      const s = sellers.get(key(u));
      return s ? clone(s) : null;
    },
    async putSeller(s) {
      sellers.set(key(s.username), clone(s));
    },
    async updateSeller(u, patch) {
      const s = sellers.get(key(u));
      if (s) sellers.set(key(u), { ...s, ...clone(patch) });
    },
    async setPinned(u, pinned) {
      const s = sellers.get(key(u));
      if (s) s.pinned = pinned;
    },
    async removeSeller(u) {
      sellers.delete(key(u));
      for (const l of ofSeller(u)) listings.delete(l.id);
      for (const prefix of ['head:', 'gone:', 'cursor:']) kv.delete(prefix + key(u));
    },

    async upsertListings(ls) {
      for (const l of ls) {
        const old = listings.get(l.id);
        listings.set(l.id, clone(old ? { ...l, firstSeenAt: old.firstSeenAt } : l));
      }
    },
    async getListings(ids) {
      const out = new Map<number, Listing>();
      for (const id of ids) {
        const l = listings.get(id);
        if (l) out.set(id, clone(l));
      }
      return out;
    },
    async listingsBySeller(u) {
      return ofSeller(u).map(clone);
    },
    async listingsByRelease(releaseId) {
      return [...listings.values()].filter((l) => l.releaseId === releaseId).map(clone);
    },
    async listingIdsBySeller(u) {
      return ofSeller(u).map((l) => l.id);
    },
    async listingsWithoutRelease(u) {
      return ofSeller(u)
        .filter((l) => l.release === null && l.status === 'for_sale')
        .map(clone);
    },
    async countListings(u) {
      return ofSeller(u).filter((l) => l.status === 'for_sale').length;
    },
    async deleteListings(ids) {
      for (const id of ids) listings.delete(id);
    },
    async deleteListingsBySeller(u) {
      for (const l of ofSeller(u)) listings.delete(l.id);
    },
    async setListingStatus(ids, status: ListingStatus) {
      for (const id of ids) {
        const l = listings.get(id);
        if (l) l.status = status;
      }
    },
    async setNoAudio(id, noAudio) {
      const l = listings.get(id);
      if (l) l.noAudio = noAudio;
    },

    async getCachedReleases(ids, dumpDate) {
      const out = new Map<number, ReleaseInfo>();
      for (const id of ids) {
        const r = releases.get(id);
        if (r && r.dumpDate === dumpDate) out.set(id, clone(r.info));
      }
      return out;
    },
    async putCachedReleases(rs, dumpDate) {
      for (const info of rs) releases.set(info.id, { info: clone(info), dumpDate });
    },

    async getStyles() {
      return clone(styles);
    },
    async putStyles(s) {
      styles = clone(s);
    },

    async addToCrate(listing, at) {
      crate.set(listing.id, { listingId: listing.id, seller: listing.seller, addedAt: at, listing: clone(listing) });
    },
    async removeFromCrate(id) {
      crate.delete(id);
    },
    async listCrate() {
      return [...crate.values()].sort((a, b) => b.addedAt.localeCompare(a.addedAt)).map(clone);
    },
    async inCrate(id) {
      return crate.has(id);
    },

    async addPassed(releaseId, at) {
      passed.set(releaseId, { releaseId, at });
    },
    async removePassed(releaseId) {
      passed.delete(releaseId);
    },
    async listPassed() {
      return [...passed.values()].map(clone);
    },

    async addHeard(listingId, videoId, at) {
      heard.set(`${listingId}:${videoId}`, { listingId, videoId, at });
    },
    async hasHeard(listingId, videoId) {
      return heard.has(`${listingId}:${videoId}`);
    },
    async listHeard() {
      return [...heard.values()].map(clone);
    },

    async saveDig(d) {
      digs.set(d.id, clone(d));
    },
    async listDigs(u) {
      return [...digs.values()]
        .filter((d) => !u || key(d.seller) === key(u))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(clone);
    },
    async deleteDig(id) {
      digs.delete(id);
    },

    async getKv(k) {
      return kv.get(k) ?? null;
    },
    async setKv(k, v) {
      kv.set(k, v);
    },

    async clearAll() {
      for (const m of [sellers, listings, releases, crate, passed, heard, digs, kv] as Map<unknown, unknown>[]) m.clear();
      styles = [];
    },
  };
}
