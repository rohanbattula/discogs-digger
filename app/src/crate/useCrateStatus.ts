import { useEffect, useMemo, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import type { CrateItem } from '../db';
import type { ListingStatus } from '../model/types';
import { useData } from '../sellers/SellersContext';
import { checkListingStatus } from '../sync/status';
import { runStatusChecks } from './statusChecks';

/**
 * FR-6.3: when the Crate opens, check each record's status in the
 * background, newest first, through the shared queue. Returns what the
 * checks found; each id is checked once per session.
 */
export function useCrateStatus(items: CrateItem[], active: boolean): ReadonlyMap<number, ListingStatus> {
  const { store } = useData();
  const { client } = useAuth();
  const [found, setFound] = useState<ReadonlyMap<number, ListingStatus>>(new Map());
  const [checked] = useState(() => new Set<number>());
  const key = useMemo(
    () =>
      [...items]
        .sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt))
        .map((i) => i.listingId)
        .join(','),
    [items],
  );

  useEffect(() => {
    if (!active || key === '') return;
    const ids = key.split(',').map(Number).filter((id) => !checked.has(id));
    if (ids.length === 0) return;
    const ac = new AbortController();
    void runStatusChecks({
      ids,
      signal: ac.signal,
      check: async (id, signal) => {
        const status = await checkListingStatus(store, client, id, signal);
        checked.add(id);
        return status;
      },
      onResult: (id, status) => setFound((prev) => new Map(prev).set(id, status)),
    });
    return () => ac.abort();
  }, [active, key, store, client, checked]);

  return found;
}
