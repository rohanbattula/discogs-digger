import {
  AbortError,
  AuthExpiredError,
  DiscogsHttpError,
  DiscogsQueue,
  FetchLike,
  NetworkError,
  RateLimitEvent,
  ResponseLike,
} from '../queue';

function res(status: number, headers: Record<string, string> = {}): ResponseLike {
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (n: string) => h[n.toLowerCase()] ?? null },
    json: async () => ({}),
    text: async () => '',
  };
}

const rl = (remaining: number) => ({
  'X-Discogs-Ratelimit': '60',
  'X-Discogs-Ratelimit-Used': String(60 - remaining),
  'X-Discogs-Ratelimit-Remaining': String(remaining),
});

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

function make(fetch: FetchLike, extra = {}) {
  return new DiscogsQueue({ fetch, random: () => 1, ...extra });
}

describe('DiscogsQueue', () => {
  it('records the rate limit headers', async () => {
    const q = make(jest.fn(async () => res(200, rl(40))));
    await q.request('u');
    expect(q.rateLimit).toEqual({ limit: 60, used: 20, remaining: 40 });
  });

  it('waits out the window once remaining is 2 or less', async () => {
    const calls: number[] = [];
    const fetch: FetchLike = async () => {
      calls.push(Date.now());
      return res(200, rl(calls.length === 1 ? 2 : 50));
    };
    const q = make(fetch);
    const events: RateLimitEvent[] = [];
    q.onRateLimit((e) => events.push(e));
    const t0 = Date.now();
    const a = q.request('a');
    const b = q.request('b');
    await jest.advanceTimersByTimeAsync(1000);
    await a;
    expect(calls).toHaveLength(1);
    expect(events[0]).toMatchObject({ state: 'waiting', seconds: 60 });
    await jest.advanceTimersByTimeAsync(58_999);
    expect(calls).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1);
    await b;
    expect(calls).toHaveLength(2);
    expect(calls[1] - t0).toBeGreaterThanOrEqual(60_000);
    expect(events[events.length - 1]).toEqual({ state: 'clear' });
  });

  it('does not throttle while plenty remains', async () => {
    const fetch = jest.fn(async () => res(200, rl(30)));
    const q = make(fetch);
    await q.request('a');
    await q.request('b');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('runs at most `concurrency` requests at once', async () => {
    let inFlight = 0;
    let peak = 0;
    const fetch: FetchLike = async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 10));
      inFlight--;
      return res(200);
    };
    const q = make(fetch, { concurrency: 2 });
    const all = Promise.all([1, 2, 3, 4, 5].map((i) => q.request(`u${i}`)));
    await jest.advanceTimersByTimeAsync(100);
    await all;
    expect(peak).toBe(2);
  });

  it('retries 5xx with exponential backoff, then succeeds', async () => {
    const times: number[] = [];
    const statuses = [500, 503, 200];
    const fetch: FetchLike = async () => {
      times.push(Date.now());
      return res(statuses[times.length - 1]);
    };
    const q = make(fetch, { backoffBaseMs: 1000 });
    const t0 = Date.now();
    const p = q.request('u');
    await jest.advanceTimersByTimeAsync(10_000);
    await expect(p).resolves.toMatchObject({ status: 200 });
    expect(times.map((t) => t - t0)).toEqual([0, 1000, 3000]);
  });

  it('gives up after 5 retries', async () => {
    const fetch = jest.fn(async () => res(500));
    const q = make(fetch);
    const p = q.request('u');
    const caught = p.catch((e) => e);
    await jest.advanceTimersByTimeAsync(120_000);
    const err = await caught;
    expect(err).toBeInstanceOf(DiscogsHttpError);
    expect(err.status).toBe(500);
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it('honours Retry-After on 429 and pauses the whole queue', async () => {
    const times: number[] = [];
    const fetch: FetchLike = async () => {
      times.push(Date.now());
      return times.length === 1 ? res(429, { 'Retry-After': '30' }) : res(200, rl(50));
    };
    const q = make(fetch);
    const events: RateLimitEvent[] = [];
    q.onRateLimit((e) => events.push(e));
    const t0 = Date.now();
    const a = q.request('a');
    const b = q.request('b');
    await jest.advanceTimersByTimeAsync(29_999);
    expect(times).toHaveLength(1);
    expect(events[0]).toMatchObject({ state: 'waiting', seconds: 30 });
    await jest.advanceTimersByTimeAsync(1);
    await Promise.all([a, b]);
    expect(times[1] - t0).toBe(30_000);
    expect(times).toHaveLength(3);
  });

  it('maps 401 to AuthExpiredError without retrying', async () => {
    const fetch = jest.fn(async () => res(401));
    const q = make(fetch);
    await expect(q.request('u')).rejects.toBeInstanceOf(AuthExpiredError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does not retry other 4xx', async () => {
    const fetch = jest.fn(async () => res(404));
    const q = make(fetch);
    await expect(q.request('u')).rejects.toMatchObject({ status: 404 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('removes an aborted request from the queue', async () => {
    let release!: () => void;
    const fetch = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>(
      () => new Promise((r) => (release = () => r(res(200)))),
    );
    const q = make(fetch);
    const first = q.request('first');
    const ac = new AbortController();
    const queued = q.request('second', { signal: ac.signal });
    ac.abort();
    await expect(queued).rejects.toBeInstanceOf(AbortError);
    release();
    await first;
    await jest.advanceTimersByTimeAsync(10);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('cancels the in-flight fetch on abort', async () => {
    const fetch: FetchLike = (_u, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('fetch aborted')));
      });
    const q = make(fetch);
    const ac = new AbortController();
    const p = q.request('u', { signal: ac.signal });
    await jest.advanceTimersByTimeAsync(1);
    ac.abort();
    await expect(p).rejects.toBeInstanceOf(AbortError);
  });

  it('cancels a request that is waiting out a rate-limit pause', async () => {
    const fetch = jest.fn(async () => res(200, rl(1)));
    const q = make(fetch);
    await q.request('a');
    const ac = new AbortController();
    const p = q.request('b', { signal: ac.signal });
    ac.abort();
    await expect(p).rejects.toBeInstanceOf(AbortError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('rejects immediately for an already-aborted signal', async () => {
    const q = make(jest.fn());
    const ac = new AbortController();
    ac.abort();
    await expect(q.request('u', { signal: ac.signal })).rejects.toBeInstanceOf(AbortError);
  });

  it('gives up on a network failure after two quick retries', async () => {
    const fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    const q = make(fetch);
    const p = q.request('u');
    const settled = expect(p).rejects.toBeInstanceOf(NetworkError);
    await jest.advanceTimersByTimeAsync(2000);
    await settled;
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('serves higher priority jobs first among those waiting', async () => {
    const order: string[] = [];
    let release: () => void = () => {};
    const fetch: FetchLike = async (url) => {
      order.push(url);
      if (url === 'first') await new Promise<void>((r) => (release = r));
      return res(200, rl(50));
    };
    const q = make(fetch);
    const all = [
      q.request('first'),
      q.request('background'),
      q.request('visible', { priority: 1 }),
      q.request('play', { priority: 2 }),
      q.request('visible2', { priority: 1 }),
    ];
    await jest.advanceTimersByTimeAsync(10);
    release();
    await jest.advanceTimersByTimeAsync(10);
    await Promise.all(all);
    expect(order).toEqual(['first', 'play', 'visible', 'visible2', 'background']);
  });
});
