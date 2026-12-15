import type { Store } from '../db/store';
import { AbortError, AuthExpiredError } from '../discogs/queue';
import type { Listing, ReleaseInfo } from '../model/types';
import type { ReleaseRow } from '../supabase/client';
import { releaseFromRow } from './mapping';

export type EnsurePriority = 'visible' | 'play';

/** Queue priorities: background sync pages are 0. */
export const PRIORITY = { visible: 1, play: 2 } as const;

/** A release that failed to load isn't asked for again for this long. */
export const FAILURE_COOLDOWN_MS = 30_000;
/** Dump date and style names stay in memory this long once loaded. */
const META_TTL_MS = 10 * 60_000;

export interface FillerDeps {
  store: Store;
  /** GET /releases/{id} mapped; null unless Electronic and Vinyl. `styleNames` filters the styles kept. */
  fetchRelease(id: number, signal: AbortSignal, priority: number, styleNames?: ReadonlySet<string>): Promise<ReleaseInfo | null>;
  /** The dump date for the release cache and the Electronic style names; may throw. */
  loadMeta(): Promise<{
    dumpDate: string;
    styleNames: ReadonlySet<string>;
    /** With `styles`, lets the catalog pass decide which releases are known; without them it is skipped. */
    maxReleaseId?: number;
    styles?: ReadonlyMap<number, string>;
  }>;
  /** Supabase get_releases; throws when unreachable. */
  getReleases?(ids: number[]): Promise<Map<number, ReleaseRow>>;
  now(): number;
}

interface Flight {
  releaseId: number;
  priority: EnsurePriority;
  ac: AbortController;
  /** Callers waiting on this release. */
  wanters: Set<object>;
  done: Promise<void>;
  /** Set when a 'play' request replaced this 'visible' one. */
  replacedBy?: Flight;
}

/**
 * NFR-12: the on-screen fallback. Fills in release details from Discogs for
 * listings that have none, one request per release however many listings
 * share it. Electronic vinyl keeps its listings (now with details); anything
 * else is deleted, as it would have been had the catalog known it.
 */
export class ReleaseFiller {
  private flights = new Map<number, Flight>();
  private failedAt = new Map<number, number>();
  private meta: { at: number; value: Awaited<ReturnType<FillerDeps['loadMeta']>> } | null = null;
  private metaLoading: Promise<Awaited<ReturnType<FillerDeps['loadMeta']>> | null> | null = null;

  private catalogRuns = 0;
  private listeners = new Set<() => void>();

  constructor(private readonly deps: FillerDeps) {}

  /** Lookups in flight (catalog passes and Discogs fetches); the "Styles still loading" banner shows only while this is true. */
  isBusy(): boolean {
    return this.catalogRuns > 0 || this.flights.size > 0;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }

  /**
   * Fills in the seller's listings that lack release details from the catalog in one batched pass, so a
   * seller synced before the catalog was loaded doesn't wait for a refresh. Releases the catalog doesn't
   * have are dropped when they are older than the dump (excluded styles) and left to the Discogs fallback
   * when newer. Never rejects; does nothing if the catalog can't be reached.
   */
  async resolveFromCatalog(username: string): Promise<void> {
    const { store, getReleases } = this.deps;
    if (!getReleases) return;
    this.catalogRuns++;
    this.notify();
    try {
      const pending = await store.listingsWithoutRelease(username);
      if (pending.length === 0) return;
      const meta = await this.loadMeta();
      if (!meta?.styles || meta.maxReleaseId === undefined) return;
      const ids = [...new Set(pending.map((l) => l.releaseId))];
      const cached = await store.getCachedReleases(ids, meta.dumpDate);
      const missing = ids.filter((id) => !cached.has(id));
      const rows = missing.length ? await getReleases(missing) : new Map<number, ReleaseRow>();
      const fresh: ReleaseInfo[] = [];
      const keep: Listing[] = [];
      const gone: number[] = [];
      for (const l of pending) {
        let info = cached.get(l.releaseId) ?? fresh.find((f) => f.id === l.releaseId);
        const row = rows.get(l.releaseId);
        if (!info && row) {
          info = releaseFromRow(row, meta.styles);
          fresh.push(info);
        }
        if (info) keep.push({ ...l, release: info });
        else if (l.releaseId <= meta.maxReleaseId) gone.push(l.id);
      }
      if (keep.length) await store.upsertListings(keep);
      if (gone.length) await store.deleteListings(gone);
      if (fresh.length) await store.putCachedReleases(fresh, meta.dumpDate);
      const left = (await store.listingsWithoutRelease(username)).length;
      await store.updateSeller(username, { itemCount: await store.countListings(username), limitedFiltering: left > 0 });
    } catch {
      // The Discogs fallback for visible rows still works.
    } finally {
      this.catalogRuns--;
      this.notify();
    }
  }

  /**
   * Settles when the listings' releases have been looked up (success or
   * failure), never rejects. `caller` identifies who is asking: a new
   * 'visible' call from the same caller drops its earlier 'visible' requests
   * that are no longer wanted, so rows that scrolled away stop costing calls.
   */
  async ensure(listingIds: number[], priority: EnsurePriority = 'visible', caller: object = {}): Promise<void> {
    try {
      const rows = await this.deps.store.getListings([...new Set(listingIds)]);
      const releaseIds = new Set<number>();
      for (const l of rows.values()) if (!l.release) releaseIds.add(l.releaseId);

      if (priority === 'visible') this.dropUnwanted(caller, releaseIds);
      if (releaseIds.size === 0) return;

      const waits: Promise<void>[] = [];
      for (const id of releaseIds) {
        const flight = this.flights.get(id);
        if (flight) {
          flight.wanters.add(caller);
          waits.push((priority === 'play' && flight.priority === 'visible' ? this.upgrade(flight, caller) : flight).done);
          continue;
        }
        const failed = this.failedAt.get(id);
        if (failed !== undefined && this.deps.now() - failed < FAILURE_COOLDOWN_MS && priority !== 'play') continue;
        waits.push(this.start(id, priority, caller).done);
      }
      await Promise.allSettled(waits);
    } catch {
      // Never throws to the caller; the rows simply stay as they are.
    }
  }

  /** The caller went away (screen closed): its 'visible' requests are no longer wanted. */
  release(caller: object): void {
    this.dropUnwanted(caller, new Set());
  }

  private dropUnwanted(caller: object, wanted: Set<number>) {
    for (const [id, flight] of this.flights) {
      if (flight.priority !== 'visible' || wanted.has(id) || !flight.wanters.has(caller)) continue;
      flight.wanters.delete(caller);
      if (flight.wanters.size === 0) flight.ac.abort();
    }
  }

  private upgrade(old: Flight, caller: object): Flight {
    const next = this.start(old.releaseId, 'play', caller);
    for (const w of old.wanters) next.wanters.add(w);
    old.replacedBy = next;
    old.ac.abort();
    return next;
  }

  private start(releaseId: number, priority: EnsurePriority, caller: object): Flight {
    const ac = new AbortController();
    const flight: Flight = { releaseId, priority, ac, wanters: new Set([caller]), done: Promise.resolve() };
    flight.done = (async () => {
      try {
        const meta = await this.loadMeta();
        const cached = meta ? (await this.deps.store.getCachedReleases([releaseId], meta.dumpDate)).get(releaseId) : undefined;
        const info =
          cached ?? (await this.deps.fetchRelease(releaseId, ac.signal, PRIORITY[priority], meta?.styleNames));
        await this.apply(releaseId, info);
        this.failedAt.delete(releaseId);
      } catch (e) {
        if (flight.replacedBy) return void (await flight.replacedBy.done);
        if (!(e instanceof AbortError) && !ac.signal.aborted) {
          if (!(e instanceof AuthExpiredError)) this.failedAt.set(releaseId, this.deps.now());
        }
      } finally {
        if (this.flights.get(releaseId) === flight) {
          this.flights.delete(releaseId);
          this.notify();
        }
      }
    })();
    this.flights.set(releaseId, flight);
    this.notify();
    return flight;
  }

  /** Writes the outcome for every stored listing of this release that still has no details. */
  private async apply(releaseId: number, info: ReleaseInfo | null): Promise<ReleaseInfo | null> {
    const { store } = this.deps;
    const pending: Listing[] = (await store.listingsByRelease(releaseId)).filter((l) => !l.release);
    if (info) {
      if (pending.length) await store.upsertListings(pending.map((l) => ({ ...l, release: info })));
      const meta = this.meta?.value;
      if (meta) await store.putCachedReleases([info], meta.dumpDate);
    } else if (pending.length) {
      await store.deleteListings(pending.map((l) => l.id));
    }
    return info;
  }

  private loadMeta(): Promise<Awaited<ReturnType<FillerDeps['loadMeta']>> | null> {
    if (this.meta && this.deps.now() - this.meta.at < META_TTL_MS) return Promise.resolve(this.meta.value);
    this.metaLoading ??= this.deps
      .loadMeta()
      .then((value) => {
        this.meta = { at: this.deps.now(), value };
        return value;
      })
      .catch(() => null)
      .finally(() => {
        this.metaLoading = null;
      });
    return this.metaLoading;
  }
}
