import { useEffect, useState } from 'react';

import type { Listing } from '../model/types';
import { useData } from '../sellers/SellersContext';

/** One stored listing, for details the queue item doesn't carry (label, year, format). */
export function useListing(listingId: number | null): Listing | null {
  const { store } = useData();
  const [found, setFound] = useState<{ id: number; listing: Listing | null } | null>(null);
  useEffect(() => {
    if (listingId === null) return;
    let alive = true;
    void store
      .getListings([listingId])
      .then((m) => alive && setFound({ id: listingId, listing: m.get(listingId) ?? null }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [store, listingId]);
  return found && found.id === listingId ? found.listing : null;
}
