// One queue for every Discogs call (NFR-11): throttles by the
// X-Discogs-Ratelimit-* headers, retries 429/5xx with backoff, and lets the
// caller cancel a request while it waits or while it is in flight.

export class AuthExpiredError extends Error {
  constructor() {
    super('Discogs session expired');
    this.name = 'AuthExpiredError';
  }
}

export class DiscogsHttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`Discogs request failed (${status})`);
    this.name = 'DiscogsHttpError';
    this.status = status;
  }
}

/** The request never got an answer: offline, or the connection dropped. */
export class NetworkError extends Error {
  constructor(readonly cause?: unknown) {
    super('Network request failed');
    this.name = 'NetworkError';
  }
}

export class AbortError extends Error {
  constructor() {
    super('Aborted');
    this.name = 'AbortError';
  }
}

export interface ResponseLike {
  status: number;
  ok: boolean;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export type FetchLike = (
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<ResponseLike>;

export type RateLimitEvent =
  | { state: 'waiting'; resumeAt: number; seconds: number }
  | { state: 'clear' };

export interface QueueOptions {
  fetch: FetchLike;
  now?: () => number;
  concurrency?: number;
  maxRetries?: number;
  /** Retries after a network failure; few, so being offline fails within seconds. */
  maxNetworkRetries?: number;
  backoffBaseMs?: number;
  networkBackoffMs?: number;
  /** Pause once this few calls remain in the current window. */
  lowWatermark?: number;
  windowMs?: number;
  random?: () => number;
}

export interface RequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  /** Higher goes first among waiting jobs (default 0; background sync). Equal priorities stay in order. */
  priority?: number;
}

interface Job {
  url: string;
  opts: RequestOptions;
  resolve: (r: ResponseLike) => void;
  reject: (e: unknown) => void;
  onAbort?: () => void;
}

export class DiscogsQueue {
  private readonly fetchFn: FetchLike;
  private readonly now: () => number;
  private readonly concurrency: number;
  private readonly maxRetries: number;
  private readonly backoffBaseMs: number;
  private readonly maxNetworkRetries: number;
  private readonly networkBackoffMs: number;
  private readonly lowWatermark: number;
  private readonly windowMs: number;
  private readonly random: () => number;

  private pending: Job[] = [];
  private active = 0;
  private pausedUntil = 0;
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<(e: RateLimitEvent) => void>();

  rateLimit: { limit?: number; used?: number; remaining?: number } = {};

  constructor(o: QueueOptions) {
    this.fetchFn = o.fetch;
    this.now = o.now ?? Date.now;
    this.concurrency = o.concurrency ?? 1;
    this.maxRetries = o.maxRetries ?? 5;
    this.backoffBaseMs = o.backoffBaseMs ?? 1000;
    this.maxNetworkRetries = o.maxNetworkRetries ?? 2;
    this.networkBackoffMs = o.networkBackoffMs ?? 500;
    this.lowWatermark = o.lowWatermark ?? 2;
    this.windowMs = o.windowMs ?? 60_000;
    this.random = o.random ?? Math.random;
  }

  /** Subscribe to "rate-limited, resuming in Ns" for the banner (FR-8.10). */
  onRateLimit(cb: (e: RateLimitEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  request(url: string, opts: RequestOptions = {}): Promise<ResponseLike> {
    return new Promise<ResponseLike>((resolve, reject) => {
      const { signal } = opts;
      if (signal?.aborted) return reject(new AbortError());
      const job: Job = { url, opts, resolve, reject };
      if (signal) {
        job.onAbort = () => {
          const i = this.pending.indexOf(job);
          if (i >= 0) {
            this.pending.splice(i, 1);
            reject(new AbortError());
          }
        };
        signal.addEventListener('abort', job.onAbort, { once: true });
      }
      const priority = opts.priority ?? 0;
      const at = this.pending.findIndex((j) => (j.opts.priority ?? 0) < priority);
      if (at < 0) this.pending.push(job);
      else this.pending.splice(at, 0, job);
      this.pump();
    });
  }

  private pump(): void {
    while (this.active < this.concurrency && this.pending.length > 0) {
      if (this.now() < this.pausedUntil) return; // the pause timer calls pump again
      const job = this.pending.shift()!;
      if (job.onAbort) job.opts.signal?.removeEventListener('abort', job.onAbort);
      this.active++;
      this.execute(job)
        .then(job.resolve, job.reject)
        .finally(() => {
          this.active--;
          this.pump();
        });
    }
  }

  private async execute(job: Job): Promise<ResponseLike> {
    const { signal } = job.opts;
    let networkFailures = 0;
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw new AbortError();
      await this.sleep(this.pausedUntil - this.now(), signal);

      let res: ResponseLike | null = null;
      try {
        const { method, headers, body } = job.opts;
        res = await this.fetchFn(job.url, { method, headers, body, signal });
      } catch (e) {
        if (signal?.aborted) throw new AbortError();
        if (++networkFailures > this.maxNetworkRetries) throw new NetworkError(e);
        await this.sleep(this.networkBackoffMs * 2 ** (networkFailures - 1), signal);
        continue;
      }

      if (res) {
        this.readRateLimit(res);
        if (res.status === 401) throw new AuthExpiredError();
        if (res.ok) return res;
        const retriable = res.status === 429 || res.status >= 500;
        if (!retriable || attempt >= this.maxRetries) throw new DiscogsHttpError(res.status);
      }

      const retryAfter = res ? Number(res.headers.get('Retry-After')) : NaN;
      const delay =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : this.backoffBaseMs * 2 ** attempt * (0.5 + this.random() * 0.5);
      if (res?.status === 429) this.pause(this.now() + delay);
      else await this.sleep(delay, signal);
    }
  }

  private readRateLimit(res: ResponseLike): void {
    const num = (n: string) => {
      const v = res.headers.get(n);
      return v == null || v === '' ? undefined : Number(v);
    };
    const remaining = num('X-Discogs-Ratelimit-Remaining');
    this.rateLimit = {
      limit: num('X-Discogs-Ratelimit') ?? this.rateLimit.limit,
      used: num('X-Discogs-Ratelimit-Used') ?? this.rateLimit.used,
      remaining: remaining ?? this.rateLimit.remaining,
    };
    // The window is a moving 60 s; wait the full window from this response.
    if (remaining !== undefined && remaining <= this.lowWatermark) {
      this.pause(this.now() + this.windowMs);
    }
  }

  private pause(until: number): void {
    if (until <= this.pausedUntil) return;
    this.pausedUntil = until;
    const ms = until - this.now();
    this.emit({ state: 'waiting', resumeAt: until, seconds: Math.ceil(ms / 1000) });
    if (this.pauseTimer) clearTimeout(this.pauseTimer);
    this.pauseTimer = setTimeout(() => {
      this.pauseTimer = null;
      this.emit({ state: 'clear' });
      this.pump();
    }, ms);
  }

  private emit(e: RateLimitEvent): void {
    this.listeners.forEach((cb) => cb(e));
  }

  private sleep(ms: number, signal?: AbortSignal): Promise<void> {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        clearTimeout(t);
        reject(new AbortError());
      };
      const t = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }
}
