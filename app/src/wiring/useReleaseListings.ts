import { useEffect, useState } from 'react';

import type { Listing } from '../model/types';
import { useData } from '../sellers/SellersContext';

/** Every for-sale copy of a release across the tracked sellers (FR-7.2). */
export function useReleaseListings(releaseId: number): Listing[] {
  const { store } = useData();
  const [listings, setListings] = useState<Listing[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void store.listingsByRelease(releaseId).then((all) => {
        if (alive) setListings(all.filter((l) => l.status === 'for_sale'));
      });
    load();
    const unsub = store.subscribe('listings', load);
    return () => {
      alive = false;
      unsub();
    };
  }, [store, releaseId]);
  return listings;
}
