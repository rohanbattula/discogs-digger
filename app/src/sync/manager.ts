import type { SyncProgress } from '../model/types';
import { runSync, SyncDeps, SyncMode } from './engine';
import type { SyncIssue } from './errors';

/** Waits before the automatic retries of a failed sync; after the last, only the Retry button remains. */
export const RETRY_DELAYS_MS = [30_000, 60_000, 120_000];

/** What the banner says: a sync that failed, and when it tries again (null: it doesn't). */
export interface PendingRetry extends SyncIssue {
  username: string;
  retryAt: number | null;
}

const IDLE: SyncProgress = { state: 'idle', pagesDone: 0, pagesTotal: null, kept: 0, dropped: 0 };

/**
 * Owns the running syncs so one keeps going when its screen closes, and a
 * seller never has two at once. Screens read progress through `get`.
 */
export class SyncManager {
  private progress = new Map<string, SyncProgress>();
  private running = new Map<string, AbortController>();
  private listeners = new Set<() => void>();
  private retries = new Map<string, { issue: PendingRetry; timer: ReturnType<typeof setTimeout> | null; attempts: number }>();
  private snapshot: readonly PendingRetry[] = [];

  constructor(private readonly getDeps: () => SyncDeps) {}

  private key = (u: string) => u.toLowerCase();

  get(username: string): SyncProgress {
    return this.progress.get(this.key(username)) ?? IDLE;
  }

  isRunning(username: string): boolean {
    return this.running.has(this.key(username));
  }

  /** Failed syncs waiting to retry, for the banners (FR-8.10). Same array until something changes. */
  issues(): readonly PendingRetry[] {
    return this.snapshot;
  }

  private publishIssues() {
    this.snapshot = [...this.retries.values()].map((r) => r.issue);
    this.listeners.forEach((cb) => cb());
  }

  private dropRetry(k: string) {
    const r = this.retries.get(k);
    if (r?.timer) clearTimeout(r.timer);
    this.retries.delete(k);
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private set(username: string, p: SyncProgress) {
    this.progress.set(this.key(username), p);
    this.listeners.forEach((cb) => cb());
  }

  /** Starts a sync unless one is already running for this seller. */
  start(username: string, mode: SyncMode = 'auto'): Promise<SyncProgress> | null {
    const k = this.key(username);
    if (this.running.has(k)) return null;
    const ac = new AbortController();
    this.running.set(k, ac);
    const attempts = this.retries.get(k)?.attempts ?? 0;
    this.dropRetry(k);
    this.snapshot = [...this.retries.values()].map((r) => r.issue);
    this.set(username, { ...IDLE, state: 'running' });
    let issue: SyncIssue | null = null;
    return runSync({ ...this.getDeps(), onIssue: (i) => (issue = i) }, {
      username,
      mode,
      signal: ac.signal,
      onProgress: (p) => this.set(username, p),
    }).then((final) => {
      this.running.delete(k);
      this.set(username, final);
      this.scheduleRetry(username, issue, final.state, attempts);
      return final;
    });
  }

  /** A failed run retries by itself a few times, further apart each time. */
  private scheduleRetry(username: string, issue: SyncIssue | null, state: SyncProgress['state'], attempts: number) {
    const k = this.key(username);
    if (!issue || state === 'cancelled' || this.running.has(k) || !this.progress.has(k)) return;
    const delay = issue.retryable ? RETRY_DELAYS_MS[attempts] : undefined;
    const retryAt = delay === undefined ? null : Date.now() + delay;
    const timer = delay === undefined ? null : setTimeout(() => void this.start(username, 'auto'), delay);
    this.retries.set(k, { issue: { ...issue, username, retryAt }, timer, attempts: attempts + 1 });
    this.publishIssues();
  }

  cancel(username: string): void {
    const k = this.key(username);
    this.running.get(k)?.abort();
    this.dropRetry(k);
    this.publishIssues();
  }

  cancelAll(): void {
    this.running.forEach((ac) => ac.abort());
    for (const k of [...this.retries.keys()]) this.dropRetry(k);
    this.publishIssues();
  }

  /** Forget a seller's progress, e.g. after removal. */
  clear(username: string): void {
    this.progress.delete(this.key(username));
    this.cancel(username);
    this.listeners.forEach((cb) => cb());
  }
}
