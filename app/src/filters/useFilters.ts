import { useCallback, useDeferredValue, useEffect, useMemo, useReducer, useRef } from 'react';

import type { Listing } from '../model/types';
import { perf } from '../perf/perf';
import { applyFilters, computeFacets, prepare, type FilterContext } from './engine';
import { DEFAULT_FILTERS, filterReducer, type Filters } from './state';

function timed<T>(fn: () => T): { results: T; ms: number } {
  const now = () => globalThis.performance?.now() ?? Date.now();
  const start = now();
  const results = fn();
  return { results, ms: Math.round(now() - start) };
}

/** Filter state in a reducer, with the index and results memoized (NFR-4). */
export function useFilteredListings(
  listings: readonly Listing[],
  ctx: FilterContext,
  initial: Filters = DEFAULT_FILTERS,
) {
  const [filters, rawDispatch] = useReducer(filterReducer, initial);
  // Reset returns "Show passed" to this screen's starting value (the Settings
  // default) rather than to off.
  const defaultShowPassed = useRef(initial.showPassed);
  const dispatch = useCallback<typeof rawDispatch>(
    (a) => rawDispatch(a.type === 'reset' && a.showPassed === undefined ? { ...a, showPassed: defaultShowPassed.current } : a),
    [],
  );
  const prepared = useMemo(() => prepare(listings), [listings]);
  const { passedReleaseIds, lastVisitAt, rates, currency, heardReleaseIds } = ctx;
  const stableCtx = useMemo<FilterContext>(
    () => ({ passedReleaseIds, lastVisitAt, rates, currency, heardReleaseIds }),
    [passedReleaseIds, lastVisitAt, rates, currency, heardReleaseIds],
  );
  // Counts cover what the list can show, so a chip's count matches the results it gives: passed and heard
  // releases are out of the tally while they are hidden.
  const { showPassed, hideHeard } = filters;
  const facets = useMemo(() => {
    const visible = prepared.filter(
      (p) =>
        (showPassed || !stableCtx.passedReleaseIds.has(p.listing.releaseId)) &&
        !(hideHeard && stableCtx.heardReleaseIds?.has(p.listing.releaseId)),
    );
    return computeFacets(visible, stableCtx);
  }, [prepared, stableCtx, showPassed, hideHeard]);
  // Typing and tapping chips stay responsive: the results follow at lower priority (NFR-10).
  const deferredFilters = useDeferredValue(filters);
  // NFR-8.6: the timing is logged in an effect; recording it while rendering updates PerfOverlay mid-render.
  const { results, ms } = useMemo(() => {
    return timed(() => applyFilters(prepared, deferredFilters, stableCtx));
  }, [prepared, deferredFilters, stableCtx]);
  useEffect(() => {
    perf.record('Filter', ms, 'other');
  }, [results, ms]);
  return { filters, dispatch, results, facets, ctx: stableCtx };
}
