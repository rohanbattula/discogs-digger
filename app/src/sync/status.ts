import type { Store } from '../db/store';
import { DiscogsClient, getMarketplaceListing } from '../discogs/client';
import type { ListingStatus } from '../model/types';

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
