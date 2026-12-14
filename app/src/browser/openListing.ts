import type { useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/**
 * Opens a listing for Buy (FR-6.4): the in-app browser sheet, or the Safari
 * view when Settings says so (DECISIONS: Discogs web sign-in).
 * Wave 3 contract: the screens worker implements the Safari branch.
 */
export function openListing(router: Router, listingId: number, where: 'builtin' | 'safari' = 'builtin'): void {
  void where;
  router.push({ pathname: '/buy/[listingId]', params: { listingId: String(listingId) } });
}
