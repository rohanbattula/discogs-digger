import * as WebBrowser from 'expo-web-browser';
import type { useRouter } from 'expo-router';

import { listingUrl } from './urls';

type Router = ReturnType<typeof useRouter>;

/**
 * Opens a listing for Buy (FR-6.4): the in-app browser sheet, or the Safari
 * view when Settings says so (DECISIONS: Discogs web sign-in).
 */
export function openListing(router: Router, listingId: number, where: 'builtin' | 'safari' = 'builtin'): void {
  if (where === 'safari') {
    const url = listingUrl(String(listingId));
    if (url) {
      void WebBrowser.openBrowserAsync(url);
      return;
    }
  }
  router.push({ pathname: '/buy/[listingId]', params: { listingId: String(listingId) } });
}
