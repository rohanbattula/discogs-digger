import { useDeferredValue, useMemo, useReducer } from 'react';

import type { Listing } from '../model/types';
import { perf } from '../perf/perf';
import { applyFilters, computeFacets, prepare, type FilterContext } from './engine';
import { DEFAULT_FILTERS, filterReducer, type Filters } from './state';

/** Filter state in a reducer, with the index and results memoized (NFR-4). */
export function useFilteredListings(
  listings: readonly Listing[],
  ctx: FilterContext,
  initial: Filters = DEFAULT_FILTERS,
) {
  const [filters, dispatch] = useReducer(filterReducer, initial);
  const prepared = useMemo(() => prepare(listings), [listings]);
  const { passedReleaseIds, lastVisitAt, rates, currency, heardReleaseIds } = ctx;
  const stableCtx = useMemo<FilterContext>(
    () => ({ passedReleaseIds, lastVisitAt, rates, currency, heardReleaseIds }),
    [passedReleaseIds, lastVisitAt, rates, currency, heardReleaseIds],
  );
  const facets = useMemo(() => computeFacets(prepared, stableCtx), [prepared, stableCtx]);
  // Typing and tapping chips stay responsive: the results follow at lower priority (NFR-10).
  const deferredFilters = useDeferredValue(filters);
  const results = useMemo(
    () => perf.timeSync('Filter', 'other', () => applyFilters(prepared, deferredFilters, stableCtx)), // NFR-8.6
    [prepared, deferredFilters, stableCtx],
  );
  return { filters, dispatch, results, facets, ctx: stableCtx };
}
