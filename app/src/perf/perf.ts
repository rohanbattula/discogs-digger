// NFR-8.6: tiny mark/measure log for screen render and fetch timings.

export interface PerfEntry {
  id: number;
  name: string;
  kind: 'render' | 'fetch' | 'other';
  ms: number;
}

const MAX_ENTRIES = 50;

export class PerfLog {
  private marks = new Map<string, number>();
  private entries: PerfEntry[] = [];
  private listeners = new Set<() => void>();
  private nextId = 1;
  private pending = false;

  constructor(private readonly now: () => number = () => globalThis.performance?.now() ?? Date.now()) {}

  mark(name: string): void {
    if (!__DEV__) return;
    this.marks.set(name, this.now());
  }

  /** Time since `mark(startMark)`; recorded under `name`. Null if the mark is unknown. */
  measure(name: string, startMark: string, kind: PerfEntry['kind'] = 'other'): number | null {
    const start = this.marks.get(startMark);
    if (start === undefined) return null;
    this.marks.delete(startMark);
    const ms = Math.round(this.now() - start);
    this.record(name, ms, kind);
    return ms;
  }

  record(name: string, ms: number, kind: PerfEntry['kind'] = 'other'): void {
    if (!__DEV__) return; // The overlay is dev only; release builds keep nothing.
    this.entries = [{ id: this.nextId++, name, kind, ms }, ...this.entries].slice(0, MAX_ENTRIES);
    this.notify();
  }

  /**
   * record() can be called while a component renders (a timed useMemo), and a
   * listener's setState then would update PerfOverlay mid-render. Deliver on a
   * microtask instead; the entries themselves are already current.
   */
  private notify(): void {
    if (this.pending) return;
    this.pending = true;
    queueMicrotask(() => {
      this.pending = false;
      this.listeners.forEach((l) => l());
    });
  }

  /** Times an async call and records it, whether it resolves or throws. */
  async time<T>(name: string, kind: PerfEntry['kind'], fn: () => Promise<T>): Promise<T> {
    const start = this.now();
    try {
      return await fn();
    } finally {
      this.record(name, Math.round(this.now() - start), kind);
    }
  }

  /** Times a synchronous call and records it. */
  timeSync<T>(name: string, kind: PerfEntry['kind'], fn: () => T): T {
    const start = this.now();
    try {
      return fn();
    } finally {
      this.record(name, Math.round(this.now() - start), kind);
    }
  }

  /** Newest first. The array identity changes only when an entry is added. */
  getEntries = (): readonly PerfEntry[] => this.entries;

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  clear(): void {
    this.entries = [];
    this.marks.clear();
    this.notify();
  }
}

export const perf = new PerfLog();
