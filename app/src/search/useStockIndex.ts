import { useEffect, useState } from 'react';

import { useData } from '../sellers/SellersContext';
import { buildIndex, type IndexEntry } from './local';

/** All synced for-sale listings across tracked sellers, indexed once and rebuilt after writes. */
export function useStockIndex(): { index: IndexEntry[]; sellerCount: number; loaded: boolean } {
  const { store } = useData();
  const [state, setState] = useState<{ index: IndexEntry[]; sellerCount: number; loaded: boolean }>({ index: [], sellerCount: 0, loaded: false });

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const load = async () => {
      const sellers = await store.listSellers();
      const lists = await Promise.all(sellers.map((s) => store.listingsBySeller(s.username)));
      if (alive) setState({ index: buildIndex(lists.flat()), sellerCount: sellers.length, loaded: true });
    };
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void load();
      }, 500); // a running sync writes often
    };
    void load();
    const unsubs = [store.subscribe('listings', schedule), store.subscribe('sellers', schedule)];
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      unsubs.forEach((u) => u());
    };
  }, [store]);

  return state;
}
