import type { Store } from '../db/store';
import { AbortError, DiscogsHttpError } from '../discogs/queue';
import { describeSyncError, LOOKUP_FAILED, SyncIssue } from './errors';
import type { Listing, ReleaseInfo, SyncProgress } from '../model/types';
import type { ReleaseRow } from '../supabase/client';
import { InventoryPage, isVinylFormat, releaseFromRow } from './mapping';

/** Stale after 24h; a stale seller still opens from the cache (FR-3.6). */
export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
/** A refresh turns into a full pass once this share of the stock is gone (DECISIONS). */
export const GONE_FULL_PASS_RATIO = 0.05;
/** Discogs may refuse pages past this one for other people's inventories. */
export const DEFAULT_PAGE_LIMIT = 100;

export interface SyncMeta {
  dumpDate: string;
  maxReleaseId: number;
  styles: ReadonlyMap<number, string>;
}

export interface SyncDeps {
  store: Store;
  fetchPage(username: string, page: number, signal: AbortSignal): Promise<InventoryPage>;
  /** Supabase get_releases; throws when Supabase is unreachable after retries. */
  getReleases(ids: number[]): Promise<Map<number, ReleaseRow>>;
  /** Discogs fallback for ids newer than the dump: null unless Electronic and Vinyl. */
  fetchRelease(id: number, signal: AbortSignal): Promise<ReleaseInfo | null>;
  /** Throws when neither Supabase nor the cache can supply it. */
  loadMeta(): Promise<SyncMeta>;
  now(): number;
  /** The seller's country from their Discogs profile, for sellers added before it was kept; null when unknown. */
  fetchCountry?(username: string, signal: AbortSignal): Promise<string | null>;
  /** Lets the UI thread breathe between batches (NFR-10). */
  yieldToUi?(): Promise<void>;
  pageLimit?: number;
  /** A failure the user should hear about: a sync page failed, or the catalog lookup did (FR-8.10). */
  onIssue?(issue: SyncIssue): void;
}

export type SyncMode = 'auto' | 'full';

export interface SyncOptions {
  username: string;
  /** 'full' is the "Full refresh" button; 'auto' decides from the seller's state. */
  mode: SyncMode;
  signal: AbortSignal;
  onProgress?(p: SyncProgress): void;
}

export function isStale(lastSyncedAt: string | null, nowMs: number): boolean {
  if (!lastSyncedAt) return true;
  const t = Date.parse(lastSyncedAt);
  return !Number.isFinite(t) || nowMs - t > STALE_AFTER_MS;
}

/** Gone listings = stored + new - total (DECISIONS, Seller refresh step 2). */
export function goneCount(prevTotal: number, newCount: number, total: number): number {
  return Math.max(0, prevTotal + newCount - total);
}

export function needsFullPass(prevTotal: number, gone: number): boolean {
  return prevTotal > 0 && gone > prevTotal * GONE_FULL_PASS_RATIO;
}

export const headKey = (u: string) => `head:${u.toLowerCase()}`;
export const goneKey = (u: string) => `gone:${u.toLowerCase()}`;

export const cursorKey = (u: string) => `cursor:${u.toLowerCase()}`;

/** Where an unfinished first sync stops, so Resume and Retry carry on from there (FR-3.4). */
interface Cursor {
  next: number;
  pages: number | null;
  total: number | null;
  newest: string | null;
  /** Skipped so far, so Resume carries the count on. */
  dropped?: number;
}

function parseCursor(v: string | null): Cursor | null {
  if (!v) return null;
  try {
    const c = JSON.parse(v) as Cursor;
    return Number.isInteger(c.next) && c.next > 1 ? c : null;
  } catch {
    return null;
  }
}

const isPagingRefused = (e: unknown) =>
  e instanceof DiscogsHttpError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429;

type Resolution = 'kept' | 'dropped' | 'fallback' | 'unresolved';

interface ScanResult {
  newCount: number;
  total: number | null;
  reachedKnown: boolean;
  capped: boolean;
  seen: Set<number>;
  newest: (Head & { raw: string }) | null;
}

/** The newest listing a completed sync saw, kept or dropped: where the next refresh stops. */
interface Head {
  at: number;
  id: number;
}

function headOf(raw: string): (Head & { raw: string }) | null {
  const h = parseHead(raw);
  return h ? { ...h, raw: raw.split('|')[0] } : null;
}

function parseHead(v: string | null): Head | null {
  const [raw, id] = (v ?? '').split('|');
  const at = Date.parse(raw);
  return Number.isFinite(at) && id ? { at, id: Number(id) } : null;
}

/** Runs one sync of one seller. Resolves with the final progress; never rejects. */
export async function runSync(deps: SyncDeps, o: SyncOptions): Promise<SyncProgress> {
  const { store } = deps;
  const { signal } = o;
  const yieldToUi = deps.yieldToUi ?? (async () => {});
  const pageLimit = deps.pageLimit ?? DEFAULT_PAGE_LIMIT;
  const nowIso = () => new Date(deps.now()).toISOString();

  const progress: SyncProgress = { state: 'running', pagesDone: 0, pagesTotal: null, kept: 0, dropped: 0 };
  const emit = () => o.onProgress?.({ ...progress });

  let meta: SyncMeta | null = null;
  let supabaseDown = false;
  let limited = false;
  const fallbackTasks: Promise<void>[] = [];

  const seller = await store.getSeller(o.username);
  if (!seller) {
    return { ...progress, state: 'error', error: 'Seller not found' };
  }
  const username = seller.username;
  const first = seller.lastSyncedAt === null;

  if (seller.country === null && deps.fetchCountry) {
    try {
      const country = await deps.fetchCountry(username, signal);
      if (country) await store.updateSeller(username, { country });
    } catch {
      // Best effort: the header just leaves the country out.
    }
  }

  // ---- release resolution (FR-3.3) -----------------------------------------

  async function resolve(listings: Listing[]): Promise<Map<Resolution, Listing[]>> {
    const out = new Map<Resolution, Listing[]>([
      ['kept', []],
      ['dropped', []],
      ['fallback', []],
      ['unresolved', []],
    ]);
    if (listings.length === 0) return out;
    if (!meta) {
      out.get('unresolved')!.push(...listings);
      return out;
    }
    const ids = [...new Set(listings.map((l) => l.releaseId))];
    const cached = await store.getCachedReleases(ids, meta.dumpDate);
    const missing = ids.filter((id) => !cached.has(id));

    let rows = new Map<number, ReleaseRow>();
    let lookedUp = false;
    if (missing.length > 0 && !supabaseDown) {
      try {
        rows = await deps.getReleases(missing);
        lookedUp = true;
      } catch {
        supabaseDown = true; // NFR-12: don't retry on every page of this run
        limited = true;
        deps.onIssue?.(LOOKUP_FAILED);
      }
    }
    const fresh: ReleaseInfo[] = [];
    for (const l of listings) {
      let info = cached.get(l.releaseId) ?? fresh.find((f) => f.id === l.releaseId);
      if (!info) {
        const row = rows.get(l.releaseId);
        if (row) {
          info = releaseFromRow(row, meta.styles);
          fresh.push(info);
        }
      }
      if (info) out.get('kept')!.push({ ...l, release: info });
      else if (!lookedUp && missing.length > 0) out.get('unresolved')!.push(l);
      else if (l.releaseId <= meta.maxReleaseId) out.get('dropped')!.push(l);
      else out.get('fallback')!.push(l);
    }
    if (fresh.length) await store.putCachedReleases(fresh, meta.dumpDate);
    return out;
  }

  /** Newer-than-dump releases: fetch from Discogs in the background, keep Electronic vinyl only. */
  function startFallback(listings: Listing[]) {
    const byRelease = new Map<number, Listing[]>();
    for (const l of listings) byRelease.set(l.releaseId, [...(byRelease.get(l.releaseId) ?? []), l]);
    for (const [releaseId, group] of byRelease) {
      fallbackTasks.push(
        (async () => {
          try {
            const info = await deps.fetchRelease(releaseId, signal);
            if (info) {
              await store.upsertListings(group.map((l) => ({ ...l, release: info })));
              if (meta) await store.putCachedReleases([info], meta.dumpDate);
              progress.kept += group.length;
            } else {
              progress.dropped += group.length;
            }
          } catch (e) {
            if (signal.aborted || e instanceof AbortError) return;
            await store.upsertListings(group); // keep unfiltered, retried next sync
            limited = true;
            progress.kept += group.length;
          }
          emit();
        })(),
      );
    }
  }

  /** Store the outcome of a resolution. `stored` are ids already in the store. */
  async function apply(res: Map<Resolution, Listing[]>, stored: Set<number>, countProgress: boolean) {
    const keep = [...res.get('kept')!, ...res.get('unresolved')!];
    if (keep.length) await store.upsertListings(keep);
    const dropped = res.get('dropped')!;
    const goneIds = dropped.filter((l) => stored.has(l.id)).map((l) => l.id);
    if (goneIds.length) await store.deleteListings(goneIds);
    const fallback = res.get('fallback')!;
    if (fallback.length) startFallback(fallback);
    if (res.get('unresolved')!.length) limited = true;
    if (countProgress) {
      progress.kept += keep.length;
      progress.dropped += dropped.length;
    }
  }

  // ---- scanning --------------------------------------------------------------

  async function scan(full: boolean, head: Head | null, resume: Cursor | null = null): Promise<ScanResult> {
    const r: ScanResult = {
      newCount: 0,
      total: null,
      reachedKnown: false,
      capped: false,
      seen: new Set(),
      newest: null,
    };
    // A first sync saves its place after every page; the pages before `resume.next` are already stored.
    const saveCursor = full && first;
    let newestRaw: string | null = null;
    let pages: number | null = null;
    let firstPage = 1;
    if (resume) {
      firstPage = resume.next;
      r.total = resume.total;
      pages = resume.pages;
      newestRaw = resume.newest;
      r.newest = newestRaw ? headOf(newestRaw) : null;
      progress.pagesTotal = pages;
      progress.pagesDone = firstPage - 1;
      progress.dropped = resume.dropped ?? 0;
      progress.kept = await store.countListings(username);
      for (const id of await store.listingIdsBySeller(username)) r.seen.add(id);
      if (pages !== null && firstPage > pages) return r;
    }
    for (let page = firstPage; ; page++) {
      if (signal.aborted) break;
      let p: InventoryPage;
      try {
        p = await deps.fetchPage(username, page, signal);
      } catch (e) {
        if (page > pageLimit && isPagingRefused(e)) {
          r.capped = true; // Discogs refuses deep pages (Risks)
          break;
        }
        if (resume && page === firstPage && e instanceof DiscogsHttpError && e.status === 404) break; // the stock shrank past the saved page
        throw e;
      }
      if (page === 1) {
        r.total = p.total;
        if (full) progress.pagesTotal = p.pages;
        r.newest = p.listings[0] ? { at: Date.parse(p.listings[0].postedAt), id: p.listings[0].id, raw: p.listings[0].postedAt } : null;
        newestRaw = r.newest ? `${r.newest.raw}|${r.newest.id}` : null;
      }
      pages = p.pages;
      const storedHere = await store.getListings(p.listings.map((l) => l.id));
      const stored = new Set(storedHere.keys());

      const batch: Listing[] = [];
      for (const l of p.listings) {
        if (!full) {
          const known = head !== null && (l.id === head.id || Date.parse(l.postedAt) < head.at);
          if (stored.has(l.id) || known) {
            r.reachedKnown = true;
            break;
          }
        }
        batch.push({ ...l, firstSeenAt: nowIso() });
        r.seen.add(l.id);
      }
      r.newCount += batch.length;
      await processPage(batch, storedHere);
      progress.pagesDone++;
      // FR-2.2: the seller's count grows with the sync, not only at the end.
      const storedCount = await store.countListings(username);
      await store.updateSeller(username, { itemCount: storedCount });
      // A full pass keeps what is in the list, so the count can't drift from it (listings can repeat across pages).
      if (full) progress.kept = storedCount;
      if (saveCursor && page < p.pages) {
        const cursor: Cursor = { next: page + 1, pages, total: r.total, newest: newestRaw, dropped: progress.dropped };
        await store.setKv(cursorKey(username), JSON.stringify(cursor));
      }
      emit();
      await yieldToUi();

      if (r.reachedKnown || page >= p.pages) break;
    }
    return r;
  }

  /** First filter, then the second one, for the listings of one page. */
  async function processPage(batch: Listing[], storedHere: Map<number, Listing>) {
    const vinyl = batch.filter((l) => isVinylFormat(l.format));
    progress.dropped += batch.length - vinyl.length;

    const toResolve: Listing[] = [];
    const known: Listing[] = [];
    for (const l of vinyl) {
      const old = storedHere.get(l.id);
      if (old?.release) {
        // Seen before: refresh price, condition and the like, keep what the sync learned.
        known.push({ ...l, release: old.release, noAudio: old.noAudio, firstSeenAt: old.firstSeenAt });
      } else {
        toResolve.push(l);
      }
    }
    if (known.length) {
      await store.upsertListings(known);
      progress.kept += known.length;
    }
    const res = await resolve(toResolve);
    await apply(res, new Set(storedHere.keys()), true);
  }

  /** Retry lookups that failed in an earlier run (NFR-12). */
  async function retryPending() {
    const pending = await store.listingsWithoutRelease(username);
    if (pending.length === 0) return;
    for (let i = 0; i < pending.length && !signal.aborted; i += 500) {
      const part = pending.slice(i, i + 500);
      const res = await resolve(part);
      await apply(res, new Set(part.map((l) => l.id)), false);
      await yieldToUi();
    }
  }

  // ---- the run ---------------------------------------------------------------

  try {
    try {
      meta = await deps.loadMeta();
    } catch {
      limited = true; // no dump date, no way to apply the found / dropped rules
    }
    emit();
    await retryPending();

    const head = parseHead(await store.getKv(headKey(username)));
    let full = o.mode === 'full' || first;
    const resume = first ? parseCursor(await store.getKv(cursorKey(username))) : null;
    let result = await scan(full, head, resume);

    const prevTotal = seller.totalListings ?? 0;
    if (!full && !signal.aborted && result.total !== null) {
      const gone = goneCount(prevTotal, result.newCount, result.total);
      await store.setKv(goneKey(username), String(gone));
      if (needsFullPass(prevTotal, gone)) {
        full = true;
        progress.pagesDone = 0;
        progress.kept = 0;
        progress.dropped = 0;
        result = await scan(true, head);
      }
    }

    await Promise.allSettled(fallbackTasks);

    if (signal.aborted) {
      progress.state = 'cancelled';
    } else {
      if (full && !result.capped) {
        // Anything stored that the whole pass didn't see is gone.
        const missing = (await store.listingsBySeller(username))
          .filter((l) => l.status === 'for_sale' && !result.seen.has(l.id))
          .map((l) => l.id);
        if (missing.length) await store.setListingStatus(missing, 'removed');
        await store.setKv(goneKey(username), '0');
      }
      progress.state = 'done';
      await store.setKv(cursorKey(username), '');
    }

    const patch: Parameters<Store['updateSeller']>[1] = {
      itemCount: await store.countListings(username),
      limitedFiltering: limited || (await store.listingsWithoutRelease(username)).length > 0,
    };
    if (progress.state === 'done') {
      patch.lastSyncedAt = nowIso();
      if (result.total !== null) patch.totalListings = result.total;
      if (full) patch.capped = result.capped;
      else if (result.capped) patch.capped = true;
      const newest = result.newest;
      if (newest && (head === null || newest.at >= head.at)) await store.setKv(headKey(username), `${newest.raw}|${newest.id}`);
    }
    await store.updateSeller(username, patch);
  } catch (e) {
    await Promise.allSettled(fallbackTasks);
    if (signal.aborted || e instanceof AbortError) {
      progress.state = 'cancelled';
    } else {
      const issue = describeSyncError(e);
      progress.state = 'error';
      progress.error = `${issue.reason}.`;
      deps.onIssue?.(issue);
    }
    await store.updateSeller(username, { itemCount: await store.countListings(username) });
  }
  emit();
  return { ...progress };
}
