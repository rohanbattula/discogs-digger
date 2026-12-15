import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useAuth } from '../auth/AuthContext';
import { useData } from '../sellers/SellersContext';
import { releaseQuery } from './release';

/**
 * NFR-8.2: start loading a release's detail when a finger lands on its row,
 * so it is ready (or close) by the time the tap completes.
 */
export function usePrefetchRelease(): (releaseId: number) => void {
  const queryClient = useQueryClient();
  const { client } = useAuth();
  const { store } = useData();
  return useCallback(
    (releaseId: number) => {
      void queryClient.prefetchQuery(releaseQuery(client, releaseId, store));
    },
    [queryClient, client, store],
  );
}
