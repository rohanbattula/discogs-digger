import * as WebBrowser from 'expo-web-browser';

import { colors } from '../theme/tokens';
import type { useRouter } from 'expo-router';

import { perf } from '../perf/perf';
import { listingUrl } from './urls';

const BUY_MARK = 'buy-tap';

/** Starts the Buy handoff clock (NFR-8.6); `openListing` stops it. */
export function markBuyTap(): void {
  perf.mark(BUY_MARK);
}

type Router = ReturnType<typeof useRouter>;

/**
 * Opens a listing for Buy (FR-6.4): the in-app browser sheet, or the Safari
 * view when Settings says so (DECISIONS: Discogs web sign-in).
 */
export function openListing(router: Router, listingId: number, where: 'builtin' | 'safari' = 'builtin'): void {
  if (where === 'safari') {
    const url = listingUrl(String(listingId));
    if (url) {
      WebBrowser.openBrowserAsync(url, {
        controlsColor: colors.accent,
        toolbarColor: colors.bg,
        dismissButtonStyle: 'done',
      }).catch(() => {
        // Another Safari view is already open (a double tap): keep that one.
      });
      perf.measure('Buy handoff', BUY_MARK);
      return;
    }
  }
  router.push({ pathname: '/buy/[listingId]', params: { listingId: String(listingId) } });
  perf.measure('Buy handoff', BUY_MARK);
}
