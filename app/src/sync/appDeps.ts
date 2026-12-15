import type { Store } from '../db/store';
import { perf } from '../perf/perf';
import { DiscogsClient, getInventoryPage, getRelease, getUserProfile } from '../discogs/client';
import { fetchDumpMeta, fetchStyles, getReleases } from '../supabase/client';
import type { SyncDeps } from './engine';
import { ReleaseFiller } from './ensure';
import { releaseFromDiscogs } from './mapping';
import { loadSyncMeta } from './meta';

/** The real dependencies: signed Discogs requests, Supabase lookups, the phone's clock. */
export function createAppSyncDeps(store: Store, client: DiscogsClient): SyncDeps {
  let styleNames: Set<string> | undefined;
  return {
    store,
    now: Date.now,
    // setTimeout(0) hands the JS thread back to touch handling between batches (NFR-10).
    yieldToUi: () => new Promise((r) => setTimeout(r, 0)),
    fetchPage: (username, page, signal) =>
      perf.time(`inventory page ${page}`, 'fetch', () => getInventoryPage(client, username, page, signal)),
    fetchCountry: async (username, signal) => (await getUserProfile(client, username, signal)).country,
    getReleases,
    fetchRelease: async (id, signal) => releaseFromDiscogs(await getRelease(client, id, signal), styleNames),
    loadMeta: async () => {
      const meta = await loadSyncMeta(store, { fetchDumpMeta: () => fetchDumpMeta(), fetchStyles: () => fetchStyles() });
      styleNames = new Set(meta.styles.values());
      return meta;
    },
  };
}

/** NFR-12: fills in release details from Discogs for listings the catalog couldn't. */
export function createAppReleaseFiller(store: Store, client: DiscogsClient): ReleaseFiller {
  return new ReleaseFiller({
    store,
    now: Date.now,
    getReleases,
    fetchRelease: async (id, signal, priority, styleNames) =>
      releaseFromDiscogs(await getRelease(client, id, signal, priority), styleNames),
    loadMeta: async () => {
      const meta = await loadSyncMeta(store, { fetchDumpMeta: () => fetchDumpMeta(), fetchStyles: () => fetchStyles() });
      return { dumpDate: meta.dumpDate, styleNames: new Set(meta.styles.values()), maxReleaseId: meta.maxReleaseId, styles: meta.styles };
    },
  });
}
