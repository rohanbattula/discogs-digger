import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import type { CrateItem } from '../db';
import type { ListingStatus } from '../model/types';
import { useData } from '../sellers/SellersContext';
import { checkIfGone } from '../sync/status';
import { runStatusChecks } from './statusChecks';

export interface CrateStatus {
  /** What the checks found. */
  found: ReadonlyMap<number, ListingStatus>;
  /** How many checks failed and are waiting for a retry (NFR-14). */
  failed: number;
  /** True from the first check until the last one settles. */
  checking: boolean;
  /** Checks the failed ones again. */
  retry(): void;
}

/**
 * FR-6.3: when the Crate opens, check each record's status in the
 * background, newest first, through the shared queue. Each id is checked
 * once per session; the sync's gating decides whether Discogs is asked at all.
 */
export function useCrateStatus(items: CrateItem[], active: boolean): CrateStatus {
  const { store } = useData();
  const { client } = useAuth();
  const [found, setFound] = useState<ReadonlyMap<number, ListingStatus>>(new Map());
  const [failedIds, setFailedIds] = useState<ReadonlySet<number>>(new Set());
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(false);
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
    queueMicrotask(() => !ac.signal.aborted && setChecking(true));
    void runStatusChecks({
      ids,
      signal: ac.signal,
      check: async (id, signal) => {
        const status = (await checkIfGone(store, client, id, signal)) ?? 'unknown';
        checked.add(id);
        return status;
      },
      onResult: (id, status) => {
        setFailedIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        if (status !== 'unknown') setFound((prev) => new Map(prev).set(id, status));
      },
      onError: (id) => setFailedIds((prev) => new Set(prev).add(id)),
    }).finally(() => {
      if (!ac.signal.aborted) setChecking(false);
    });
    return () => ac.abort();
  }, [active, key, store, client, checked, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { found, failed: failedIds.size, checking, retry };
}
