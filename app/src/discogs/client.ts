import { config } from '../config';
import { perf } from '../perf/perf';
import { buildAuthHeader, Credentials } from '../auth/oauth';
import type { ListingStatus } from '../model/types';
import { DiscogsReleaseJson, InventoryPage, InventoryPageJson, listingStatusFromDiscogs, mapInventoryPage } from '../sync/mapping';
import { AuthExpiredError, DiscogsHttpError, DiscogsQueue, FetchLike, RequestOptions, ResponseLike } from './queue';

export const API_BASE = 'https://api.discogs.com';
// Generic on purpose: no personal details in the user agent.
export const USER_AGENT = 'Digger/0.1 +https://github.com';

export const queue = new DiscogsQueue({
  fetch: (url, init) => fetch(url, init) as unknown as Promise<ResponseLike>,
});

export interface DiscogsClientOptions {
  queue: DiscogsQueue;
  consumerKey: string;
  consumerSecret: string;
  getCredentials: () => Credentials | null;
  /** Called on any 401 so the app can move to the expired state (FR-1.5). */
  onAuthExpired: () => void;
}

export interface DiscogsClient {
  /** Signed request through the shared queue. Paths start with "/". */
  request(path: string, opts?: RequestOptions): Promise<ResponseLike>;
  getJson<T>(path: string, opts?: RequestOptions): Promise<T>;
}

/** "GET /users/x/inventory p3": the path without its query, plus the page number if there is one. */
export function perfLabel(path: string): string {
  const [base, query = ''] = path.split('?');
  const page = /(?:^|&)page=(\d+)/.exec(query)?.[1];
  return `GET ${base}${page ? ` p${page}` : ''}`;
}

export function createDiscogsClient(o: DiscogsClientOptions): DiscogsClient {
  async function request(path: string, opts: RequestOptions = {}) {
    const creds = o.getCredentials();
    const authorization = buildAuthHeader({
      consumerKey: o.consumerKey,
      consumerSecret: o.consumerSecret,
      token: creds?.token,
      tokenSecret: creds?.tokenSecret,
    });
    try {
      // NFR-8.6: time to response, rate-limit waits included, as the user feels it.
      return await perf.time(perfLabel(path), 'fetch', () => o.queue.request(`${API_BASE}${path}`, {
        ...opts,
        headers: { 'User-Agent': USER_AGENT, Authorization: authorization, ...opts.headers },
      }));
    } catch (e) {
      if (e instanceof AuthExpiredError) o.onAuthExpired();
      throw e;
    }
  }
  return {
    request,
    getJson: async <T>(path: string, opts?: RequestOptions) =>
      (await (await request(path, opts)).json()) as T,
  };
}

export type { FetchLike };
export const discogsKeys = () => ({
  consumerKey: config.discogsConsumerKey,
  consumerSecret: config.discogsConsumerSecret,
});

// Endpoint helpers (M2). Each goes through the shared queue via `client`.

export interface SellerProfile {
  username: string;
  avatarUrl: string | null;
  /** The last part of the profile's location, e.g. "Germany". */
  country: string | null;
  /** Seller rating, percent, when the user sells. */
  rating: number | null;
  numForSale: number | null;
}

interface ProfileJson {
  username: string;
  avatar_url?: string;
  location?: string;
  seller_rating?: number | string;
  num_for_sale?: number;
}

/** "Berlin, Germany" gives "Germany"; free text that is empty gives null. */
export function countryFromLocation(location: string | undefined | null): string | null {
  const last = (location ?? '').split(',').pop()?.trim();
  return last ? last : null;
}

/** GET /users/{username}. Throws DiscogsHttpError(404) for an unknown user. */
export async function getUserProfile(
  client: DiscogsClient,
  username: string,
  signal?: AbortSignal,
): Promise<SellerProfile> {
  const j = await client.getJson<ProfileJson>(`/users/${encodeURIComponent(username)}`, { signal });
  const rating = j.seller_rating === undefined ? NaN : Number(j.seller_rating);
  return {
    username: j.username,
    avatarUrl: j.avatar_url || null,
    country: countryFromLocation(j.location),
    rating: Number.isFinite(rating) ? rating : null,
    numForSale: typeof j.num_for_sale === 'number' ? j.num_for_sale : null,
  };
}

/** One page (100 listings) of a seller's for-sale inventory, newest first. */
export async function getInventoryPage(
  client: DiscogsClient,
  username: string,
  page: number,
  signal?: AbortSignal,
  nowIso: string = new Date().toISOString(),
): Promise<InventoryPage> {
  const path =
    `/users/${encodeURIComponent(username)}/inventory` +
    `?status=For+Sale&per_page=100&page=${page}&sort=listed&sort_order=desc`;
  return mapInventoryPage(await client.getJson<InventoryPageJson>(path, { signal }), username, nowIso);
}

/** GET /releases/{id}, raw (see releaseFromDiscogs for the Electronic + Vinyl check). */
export function getRelease(
  client: DiscogsClient,
  id: number,
  signal?: AbortSignal,
  priority?: number,
): Promise<DiscogsReleaseJson> {
  return client.getJson(`/releases/${id}`, { signal, priority });
}

export interface MarketplaceListing {
  id: number;
  status: ListingStatus;
  seller: string | null;
  price: number | null;
  currency: string | null;
}

interface MarketplaceJson {
  id: number;
  status?: string;
  seller?: { username?: string };
  price?: { value?: number; currency?: string };
}

/** GET /marketplace/listings/{id}. A 404 means the listing is gone: status 'removed'. */
export async function getMarketplaceListing(
  client: DiscogsClient,
  id: number,
  signal?: AbortSignal,
): Promise<MarketplaceListing> {
  try {
    const j = await client.getJson<MarketplaceJson>(`/marketplace/listings/${id}`, { signal });
    return {
      id,
      status: listingStatusFromDiscogs(j.status),
      seller: j.seller?.username ?? null,
      price: j.price?.value ?? null,
      currency: j.price?.currency ?? null,
    };
  } catch (e) {
    if (e instanceof DiscogsHttpError && e.status === 404) {
      return { id, status: 'removed', seller: null, price: null, currency: null };
    }
    throw e;
  }
}

/** PUT /users/{username}/wants/{release_id} (FR-6.7). Adding twice is harmless. */
export async function addToWantlist(client: DiscogsClient, username: string, releaseId: number): Promise<void> {
  await client.request(`/users/${encodeURIComponent(username)}/wants/${releaseId}`, { method: 'PUT' });
}
