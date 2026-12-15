import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { useAuth } from '../auth/AuthContext';
import { perf } from '../perf/perf';
import { useData } from '../sellers/SellersContext';
import { useSettings } from '../settings/SettingsProvider';
import { checkIfGone } from '../sync/status';
import { useToast } from '../ui/ToastProvider';
import { SOLD_TEXT } from '../wiring/triage';
import { openListing } from './openListing';

/**
 * Buy for the screens (FR-6.4): the gated status check first, so a record
 * that is gone says so instead of opening a dead page, then the listing in
 * the browser Settings picks. A failed check never blocks Buy: Discogs'
 * page says if it is gone. Records the time from tap to handoff (NFR-8.6).
 */
export function useBuy(): (listingId: number) => void {
  const router = useRouter();
  const { store } = useData();
  const { client } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();
  const where = settings.openListingsIn;
  return useCallback(
    (listingId: number) => {
      const start = Date.now();
      void (async () => {
        let status: Awaited<ReturnType<typeof checkIfGone>> = null;
        try {
          status = await checkIfGone(store, client, listingId);
        } catch {
          // Offline or rate limited: open the page anyway.
        }
        if (status === 'sold' || status === 'removed') {
          toast.show(SOLD_TEXT[status]);
          return;
        }
        openListing(router, listingId, where);
        perf.record('Buy handoff', Date.now() - start);
      })();
    },
    [router, store, client, where, toast],
  );
}
