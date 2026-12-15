import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import type { CrateItem, Dig, HeardEntry, PassedRelease, Topic } from '../db';
import type { SellerProfile } from '../discogs/client';
import type { Listing, Seller, SyncProgress } from '../model/types';
import type { SyncMode } from '../sync/engine';
import { isStale } from '../sync/engine';
import type { EnsurePriority } from '../sync/ensure';
import { useData } from './SellersContext';

const DEBOUNCE_MS = 150;

/**
 * Reads from the store, re-reading (debounced, so a running sync doesn't
 * thrash) after writes to any of `topics`. Returns the value and a setter
 * for optimistic updates (NFR-8.3); the next read replaces it.
 */
function useStoreQuery<T>(
  topics: Topic[],
  load: () => Promise<T>,
  initial: T,
  key: string,
): [T, (next: T | ((prev: T) => T)) => void, boolean] {
  const { store } = useData();
  const [value, setValue] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const topicKey = topics.join(',');

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let seq = 0;
    let applied = 0;
    const read = () => {
      const mine = ++seq;
      loadRef.current().then((v) => {
        // Apply any read newer than the last one applied: during a sync a read can take longer than the
        // gap between writes, and dropping every read that was overtaken left the list empty until the end.
        if (alive && mine > applied) {
          applied = mine;
          setValue(v);
          setLoaded(true);
        }
      });
    };
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        read();
      }, DEBOUNCE_MS);
    };
    read();
    const unsubs = topicKey.split(',').map((t) => store.subscribe(t as Topic, schedule));
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      unsubs.forEach((u) => u());
    };
  }, [store, topicKey, key]);

  return [value, setValue, loaded];
}

const byName = (a: Seller, b: Seller) => a.username.localeCompare(b.username);

/** Pinned first, then the rest; each group alphabetical (FR-2.2). */
export function sortSellers(sellers: Seller[]): Seller[] {
  return [...sellers].sort((a, b) => Number(b.pinned) - Number(a.pinned) || byName(a, b));
}

export function useSellers() {
  const { store, manager } = useData();
  const [sellers, setSellers, loaded] = useStoreQuery<Seller[]>(
    ['sellers'],
    async () => sortSellers(await store.listSellers()),
    [],
    '',
  );

  const addSeller = useCallback(
    async (profile: SellerProfile) => {
      if (await store.getSeller(profile.username)) return;
      const seller: Seller = {
        username: profile.username,
        avatarUrl: profile.avatarUrl,
        country: profile.country,
        rating: profile.rating,
        itemCount: null,
        totalListings: null,
        pinned: false,
        addedAt: new Date().toISOString(),
        lastSyncedAt: null,
        lastVisitedAt: null,
        capped: false,
        limitedFiltering: false,
      };
      setSellers((prev) => sortSellers([...prev, seller]));
      await store.putSeller(seller);
    },
    [store, setSellers],
  );

  const removeSeller = useCallback(
    async (username: string) => {
      setSellers((prev) => prev.filter((s) => s.username !== username));
      manager.clear(username);
      await store.removeSeller(username);
    },
    [store, manager, setSellers],
  );

  const setPinned = useCallback(
    async (username: string, pinned: boolean) => {
      setSellers((prev) => sortSellers(prev.map((s) => (s.username === username ? { ...s, pinned } : s))));
      await store.setPinned(username, pinned);
    },
    [store, setSellers],
  );

  return { sellers, loaded, addSeller, removeSeller, setPinned };
}

export function useSeller(username: string): Seller | null {
  const { store } = useData();
  const [seller] = useStoreQuery<Seller | null>(['sellers'], () => store.getSeller(username), null, username);
  return seller;
}

/** The seller's for-sale listings, newest first; updates while a sync runs. */
export function useSellerListings(username: string): { listings: Listing[]; loaded: boolean } {
  const { store } = useData();
  const [listings, , loaded] = useStoreQuery<Listing[]>(
    ['listings'],
    async () =>
      (await store.listingsBySeller(username))
        .filter((l) => l.status === 'for_sale')
        .sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt)),
    [],
    username,
  );
  return { listings, loaded };
}

export function useSync(username: string) {
  const { manager } = useData();
  const progress: SyncProgress = useSyncExternalStore(
    (cb) => manager.subscribe(cb),
    () => manager.get(username),
  );

  const start = useCallback((mode: SyncMode = 'auto') => manager.start(username, mode), [manager, username]);
  const cancel = useCallback(() => manager.cancel(username), [manager, username]);
  const fullRefresh = useCallback(() => manager.start(username, 'full'), [manager, username]);
  /** Opening a stale or never-synced seller refreshes it; fresh ones open from the cache. */
  const refreshIfStale = useCallback(
    (seller: Seller) => {
      if (!manager.isRunning(username) && isStale(seller.lastSyncedAt, Date.now())) manager.start(username, 'auto');
    },
    [manager, username],
  );
  return { progress, running: progress.state === 'running', start, cancel, fullRefresh, refreshIfStale };
}

// ---- crate, passed, heard, digs (wave 2 builds on these) ---------------------

export function useCrate() {
  const { store } = useData();
  const [items, setItems] = useStoreQuery<CrateItem[]>(['crate'], () => store.listCrate(), [], '');
  const ids = useMemo(() => new Set(items.map((i) => i.listingId)), [items]);

  const add = useCallback(
    async (listing: Listing) => {
      const at = new Date().toISOString();
      setItems((prev) => [{ listingId: listing.id, seller: listing.seller, addedAt: at, listing }, ...prev]);
      await store.addToCrate(listing, at);
    },
    [store, setItems],
  );
  const remove = useCallback(
    async (listingId: number) => {
      setItems((prev) => prev.filter((i) => i.listingId !== listingId));
      await store.removeFromCrate(listingId);
    },
    [store, setItems],
  );
  const has = useCallback((listingId: number) => ids.has(listingId), [ids]);
  return { items, ids, has, add, remove };
}

export function usePassed() {
  const { store } = useData();
  const [list, setList] = useStoreQuery<PassedRelease[]>(['passed'], () => store.listPassed(), [], '');
  const ids = useMemo(() => new Set(list.map((p) => p.releaseId)), [list]);
  const pass = useCallback(
    async (releaseId: number) => {
      const at = new Date().toISOString();
      setList((prev) => [...prev.filter((p) => p.releaseId !== releaseId), { releaseId, at }]);
      await store.addPassed(releaseId, at);
    },
    [store, setList],
  );
  const unpass = useCallback(
    async (releaseId: number) => {
      setList((prev) => prev.filter((p) => p.releaseId !== releaseId));
      await store.removePassed(releaseId);
    },
    [store, setList],
  );
  return { list, ids, pass, unpass };
}

export function useHeard() {
  const { store } = useData();
  const [list, setList] = useStoreQuery<HeardEntry[]>(['heard'], () => store.listHeard(), [], '');
  const listingIds = useMemo(() => new Set(list.map((h) => h.listingId)), [list]);
  const markHeard = useCallback(
    async (listingId: number, videoId: string) => {
      const at = new Date().toISOString();
      setList((prev) => [...prev, { listingId, videoId, at }]);
      await store.addHeard(listingId, videoId, at);
    },
    [store, setList],
  );
  return { list, listingIds, markHeard };
}

export function useDigs(username?: string) {
  const { store } = useData();
  const [digs, setDigs] = useStoreQuery<Dig[]>(['digs'], () => store.listDigs(username), [], username ?? '');
  const save = useCallback(
    async (dig: Dig) => {
      setDigs((prev) => [dig, ...prev.filter((d) => d.id !== dig.id)]);
      await store.saveDig(dig);
    },
    [store, setDigs],
  );
  const remove = useCallback(
    async (id: string) => {
      setDigs((prev) => prev.filter((d) => d.id !== id));
      await store.deleteDig(id);
    },
    [store, setDigs],
  );
  return { digs, save, remove };
}

/** Crate sellers that aren't on Home yet (FR-2.4), with how many crated records each has. */
export function useSuggestedSellers(): { username: string; crated: number }[] {
  const { items } = useCrate();
  const { sellers } = useSellers();
  return useMemo(() => {
    const have = new Set(sellers.map((s) => s.username.toLowerCase()));
    const counts = new Map<string, number>();
    for (const i of items) {
      if (have.has(i.seller.toLowerCase())) continue;
      counts.set(i.seller, (counts.get(i.seller) ?? 0) + 1);
    }
    return [...counts].map(([username, crated]) => ({ username, crated })).sort((a, b) => b.crated - a.crated);
  }, [items, sellers]);
}

/**
 * The previous visit time, read once when the screen opens. The new visit is
 * written when the screen loses focus (a release opens on top of it), when
 * the app goes to the background and when the screen closes, so "New since
 * last visit" compares against the visit before this one. `ready` turns true
 * once the previous visit has loaded; filter on it only after that.
 */
export function useVisit(username: string): { lastVisit: string | null; ready: boolean } {
  const { store } = useData();
  const [state, setState] = useState<{ lastVisit: string | null; ready: boolean }>({ lastVisit: null, ready: false });
  const loaded = useRef(false);
  const focused = useRef(false);

  useEffect(() => {
    let alive = true;
    loaded.current = false;
    store.getSeller(username).then((s) => {
      if (!alive) return;
      loaded.current = true;
      setState({ lastVisit: s?.lastVisitedAt ?? null, ready: true });
    });
    return () => {
      alive = false;
    };
  }, [store, username]);

  useEffect(() => {
    // Never overwrite the visit before the previous one has been read.
    const write = () => {
      if (!loaded.current) return;
      void store.getSeller(username).then((s) => {
        if (s) void store.updateSeller(username, { lastVisitedAt: new Date().toISOString() });
      });
    };
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active' && focused.current) write();
    });
    return () => {
      sub.remove();
      write();
    };
  }, [store, username]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        if (loaded.current) void store.updateSeller(username, { lastVisitedAt: new Date().toISOString() });
      };
    }, [store, username]),
  );

  return state;
}

export type { EnsurePriority } from '../sync/ensure';

/**
 * NFR-12: fills in release details (styles, label, videos) from Discogs for
 * listings that have none, for example while the catalog lookup is
 * unavailable. Screens call it with the listings they show ('visible') or are
 * about to play ('play'); the promise settles when those lookups finish and
 * never rejects. Rows fill in live as the store notifies. A new 'visible'
 * call from the same screen drops its earlier requests for rows that are no
 * longer in view.
 */
export function useEnsureReleases(): (listingIds: number[], priority?: EnsurePriority) => Promise<void> {
  const { filler } = useData();
  const [caller] = useState(() => ({}));
  useEffect(() => () => filler.release(caller), [filler, caller]);
  return useCallback((listingIds, priority = 'visible') => filler.ensure(listingIds, priority, caller), [filler, caller]);
}

/** True while release lookups (catalog or Discogs) are in flight. */
export function useLookupsBusy(): boolean {
  const { filler } = useData();
  return useSyncExternalStore(
    (cb) => filler.subscribe(cb),
    () => filler.isBusy(),
  );
}
