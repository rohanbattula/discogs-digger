import type { Store } from '../db/store';
import { DiscogsClient, getMarketplaceListing } from '../discogs/client';
import type { ListingStatus } from '../model/types';
import { goneKey } from './engine';

/**
 * The lazy status check (DECISIONS, Seller refresh step 3): ask Discogs about
 * one listing and record the answer. Call it when the Crate opens, before Buy
 * and when the record comes up in the queue. Returns the status it found.
 */
export async function checkListingStatus(
  store: Store,
  client: DiscogsClient,
  listingId: number,
  signal?: AbortSignal,
): Promise<ListingStatus> {
  const { status } = await getMarketplaceListing(client, listingId, signal);
  if (status !== 'unknown') await store.setListingStatus([listingId], status);
  return status;
}

/**
 * The gated form of the lazy check: only asks Discogs when the listing's
 * seller has listings that went missing since the last full pass (the `gone:`
 * count the sync writes; DECISIONS, step 3). Otherwise returns null without a
 * request, as it does for a listing the phone doesn't know.
 */
export async function checkIfGone(
  store: Store,
  client: DiscogsClient,
  listingId: number,
  signal?: AbortSignal,
): Promise<ListingStatus | null> {
  const listing = (await store.getListings([listingId])).get(listingId);
  if (!listing) return null;
  const gone = Number(await store.getKv(goneKey(listing.seller)));
  if (!(gone > 0)) return null;
  return checkListingStatus(store, client, listingId, signal);
}
