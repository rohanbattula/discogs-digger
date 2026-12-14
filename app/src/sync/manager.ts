import type { SyncProgress } from '../model/types';
import { runSync, SyncDeps, SyncMode } from './engine';

const IDLE: SyncProgress = { state: 'idle', pagesDone: 0, pagesTotal: null, kept: 0, dropped: 0 };

/**
 * Owns the running syncs so one keeps going when its screen closes, and a
 * seller never has two at once. Screens read progress through `get`.
 */
export class SyncManager {
  private progress = new Map<string, SyncProgress>();
  private running = new Map<string, AbortController>();
  private listeners = new Set<() => void>();

  constructor(private readonly getDeps: () => SyncDeps) {}

  private key = (u: string) => u.toLowerCase();

  get(username: string): SyncProgress {
    return this.progress.get(this.key(username)) ?? IDLE;
  }

  isRunning(username: string): boolean {
    return this.running.has(this.key(username));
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
    this.set(username, { ...IDLE, state: 'running' });
    return runSync(this.getDeps(), {
      username,
      mode,
      signal: ac.signal,
      onProgress: (p) => this.set(username, p),
    }).then((final) => {
      this.running.delete(k);
      this.set(username, final);
      return final;
    });
  }

  cancel(username: string): void {
    this.running.get(this.key(username))?.abort();
  }

  cancelAll(): void {
    this.running.forEach((ac) => ac.abort());
  }

  /** Forget a seller's progress, e.g. after removal. */
  clear(username: string): void {
    this.cancel(username);
    this.progress.delete(this.key(username));
    this.listeners.forEach((cb) => cb());
  }
}
