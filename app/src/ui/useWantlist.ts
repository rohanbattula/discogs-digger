import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import { addWant, loadWantIds, removeWant } from '../discogs/wants';
import { useData } from '../sellers/SellersContext';

/**
 * FR-6.7: whether a release is on the user's wantlist, and a toggle for it.
 * The ids come from the stored copy (refreshed at most daily); the toggle
 * updates at once and undoes itself if Discogs says no (NFR-8.3).
 * `wanted` is null until the ids are known; `username` empty means signed out.
 */
export function useWantlist(releaseId: number, username: string) {
  const { store } = useData();
  const { client } = useAuth();
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!username) return;
    const ac = new AbortController();
    loadWantIds(store, client, username, Date.now(), ac.signal)
      .then((w) => setWanted(w.ids.includes(releaseId)))
      .catch(() => {});
    return () => ac.abort();
  }, [store, client, username, releaseId]);

  /** Resolves false when Discogs refused, so the caller can say so. */
  const toggle = useCallback(async (): Promise<boolean> => {
    if (!username || busy) return true;
    const next = !wanted;
    setWanted(next);
    setBusy(true);
    try {
      await (next ? addWant(store, client, username, releaseId) : removeWant(store, client, username, releaseId));
      return true;
    } catch {
      setWanted(!next);
      return false;
    } finally {
      setBusy(false);
    }
  }, [store, client, username, releaseId, wanted, busy]);

  return { wanted, busy, toggle };
}
