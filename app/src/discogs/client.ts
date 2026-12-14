import { config } from '../config';
import { buildAuthHeader, Credentials } from '../auth/oauth';
import { AuthExpiredError, DiscogsQueue, FetchLike, RequestOptions, ResponseLike } from './queue';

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
      return await o.queue.request(`${API_BASE}${path}`, {
        ...opts,
        headers: { 'User-Agent': USER_AGENT, Authorization: authorization, ...opts.headers },
      });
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
