import type { ListingStatus } from '../model/types';

export interface StatusCheckOptions {
  /** Listing ids, checked in this order (newest first). */
  ids: number[];
  check(id: number, signal: AbortSignal): Promise<ListingStatus>;
  onResult(id: number, status: ListingStatus): void;
  /** A check that threw (offline, rate limited); not called for an abort. */
  onError?(id: number): void;
  signal: AbortSignal;
  /** The shared queue throttles anyway; this only bounds what waits in it. */
  concurrency?: number;
}

/** Runs the lazy status checks in the background. A failed check is skipped and reported through onError. */
export async function runStatusChecks(o: StatusCheckOptions): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < o.ids.length && !o.signal.aborted) {
      const id = o.ids[next++];
      try {
        const status = await o.check(id, o.signal);
        if (!o.signal.aborted) o.onResult(id, status);
      } catch {
        // Offline, rate limited or aborted: leave the item as it was.
        if (!o.signal.aborted) o.onError?.(id);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(o.concurrency ?? 2, o.ids.length) }, worker));
}
