export const CART_URL = 'https://www.discogs.com/sell/cart';

/** Listing ids are numeric; anything else is rejected so no odd path reaches the WebView. */
export function listingUrl(listingId: string | undefined): string | null {
  if (!listingId || !/^\d{1,12}$/.test(listingId)) return null;
  return `https://www.discogs.com/sell/item/${listingId}`;
}

/** The web page the toolbar's Open in Safari should open: where the user is now. */
export function externalUrl(currentUrl: string | undefined, fallback: string): string {
  return currentUrl && /^https:\/\/([a-z0-9-]+\.)*discogs\.com(\/|$)/i.test(currentUrl) ? currentUrl : fallback;
}
