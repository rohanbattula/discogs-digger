import { createContext, useContext, useSyncExternalStore } from 'react';

/**
 * Listing ids in the Crate. A Set that tells listeners when it changes, so
 * the triage handlers can change it at once (NFR-8.3) and every heart
 * re-renders from it.
 */
export class LikedSet extends Set<number> {
  private listeners = new Set<() => void>();

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private emit() {
    this.listeners.forEach((l) => l());
  }

  add(id: number): this {
    const had = this.has(id);
    super.add(id);
    if (!had) this.emit();
    return this;
  }

  delete(id: number): boolean {
    const had = super.delete(id);
    if (had) this.emit();
    return had;
  }

  /** The Crate as the store now has it. */
  replace(ids: Iterable<number>): void {
    const next = new Set(ids);
    if (next.size === this.size && [...next].every((i) => this.has(i))) return;
    super.clear();
    for (const i of next) super.add(i);
    this.emit();
  }
}

export const LikedContext = createContext<LikedSet | null>(null);

/** Whether a listing is in the Crate; re-renders when that changes, from any screen. */
export function useIsLiked(listingId: number | null): boolean {
  const liked = useContext(LikedContext);
  return useSyncExternalStore(
    liked?.subscribe ?? noSubscribe,
    () => (liked !== null && listingId !== null ? liked.has(listingId) : false),
  );
}

const noSubscribe = () => () => {};
