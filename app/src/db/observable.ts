import type { Store } from './store';

export type Topic = 'sellers' | 'listings' | 'crate' | 'passed' | 'heard' | 'digs' | 'kv';

export interface ObservableStore extends Store {
  /** Called after any write that touches `topic`. Returns an unsubscribe. */
  subscribe(topic: Topic, cb: () => void): () => void;
}

const WRITES: Partial<Record<keyof Store, Topic[]>> = {
  putSeller: ['sellers'],
  updateSeller: ['sellers'],
  setPinned: ['sellers'],
  removeSeller: ['sellers', 'listings', 'kv'],
  upsertListings: ['listings'],
  deleteListings: ['listings'],
  deleteListingsBySeller: ['listings'],
  setListingStatus: ['listings'],
  setNoAudio: ['listings'],
  addToCrate: ['crate'],
  removeFromCrate: ['crate'],
  addPassed: ['passed'],
  removePassed: ['passed'],
  addHeard: ['heard'],
  saveDig: ['digs'],
  deleteDig: ['digs'],
  setKv: ['kv'],
  clearAll: ['sellers', 'listings', 'crate', 'passed', 'heard', 'digs', 'kv'],
};

/** Wraps a Store so hooks can re-read after writes. */
export function observeStore(store: Store): ObservableStore {
  const listeners = new Map<Topic, Set<() => void>>();
  const wrapped: Record<string, unknown> = { ...store };
  for (const [name, topics] of Object.entries(WRITES) as [keyof Store, Topic[]][]) {
    const fn = store[name] as (...args: unknown[]) => Promise<unknown>;
    wrapped[name] = async (...args: unknown[]) => {
      const result = await fn.apply(store, args);
      for (const t of topics) listeners.get(t)?.forEach((cb) => cb());
      return result;
    };
  }
  wrapped.subscribe = (topic: Topic, cb: () => void) => {
    const set = listeners.get(topic) ?? new Set();
    set.add(cb);
    listeners.set(topic, set);
    return () => set.delete(cb);
  };
  return wrapped as unknown as ObservableStore;
}
