import { createMemoryStore } from '../../db/memoryStore';
import { listing, seller } from '../../db/testing';
import { AuthExpiredError, DiscogsHttpError, NetworkError } from '../../discogs/queue';
import { loadSyncMeta } from '../meta';
import { SyncManager } from '../manager';
import type { SyncDeps } from '../engine';

function deps(): SyncDeps {
  const store = createMemoryStore();
  void store.putSeller(seller('Wax_Co'));
  return {
    store,
    now: () => 0,
    fetchPage: async (_u, page, signal) => {
      await new Promise((r) => setTimeout(r, 5));
      if (signal.aborted) throw new Error('aborted');
      return { listings: [listing(page, { format: 'CD' })], page, pages: 50, total: 50 };
    },
    getReleases: async () => new Map(),
    fetchRelease: async () => null,
    loadMeta: async () => ({ dumpDate: 'd', maxReleaseId: 1, styles: new Map() }),
  };
}

describe('SyncManager', () => {
  it('runs one sync per seller and reports the result', async () => {
    const d = deps();
    d.fetchPage = async (_u, page) => ({ listings: [], page, pages: 1, total: 0 });
    const m = new SyncManager(() => d);
    const seen: string[] = [];
    m.subscribe(() => seen.push(m.get('wax_co').state));
    const p = m.start('Wax_Co');
    expect(m.start('wax_co')).toBeNull();
    expect((await p)?.state).toBe('done');
    expect(m.isRunning('Wax_Co')).toBe(false);
    expect(seen[0]).toBe('running');
    expect(m.get('Wax_Co').state).toBe('done');
  });

  it('cancels a running sync', async () => {
    const m = new SyncManager(() => deps());
    const p = m.start('Wax_Co')!;
    await new Promise((r) => setTimeout(r, 12));
    m.cancel('Wax_Co');
    expect((await p).state).toBe('cancelled');
  });
});

describe('loadSyncMeta', () => {
  it('caches Supabase answers and falls back to them offline', async () => {
    const store = createMemoryStore();
    const up = await loadSyncMeta(store, {
      fetchDumpMeta: async () => ({ dumpDate: '2026-12-01', maxReleaseId: 99 }),
      fetchStyles: async () => [{ id: 1, name: 'Techno' }],
    });
    expect(up.styles.get(1)).toBe('Techno');
    const down = await loadSyncMeta(store, {
      fetchDumpMeta: async () => {
        throw new Error('offline');
      },
      fetchStyles: async () => [],
    });
    expect(down).toMatchObject({ dumpDate: '2026-12-01', maxReleaseId: 99 });
    expect(down.styles.get(1)).toBe('Techno');
    await expect(
      loadSyncMeta(createMemoryStore(), {
        fetchDumpMeta: async () => {
          throw new Error('offline');
        },
        fetchStyles: async () => [],
      }),
    ).rejects.toThrow('offline');
  });
});

describe('SyncManager retries', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('retries a failed sync by itself, further apart each time, then stops', async () => {
    const d = deps();
    let calls = 0;
    d.fetchPage = async () => {
      calls++;
      throw new DiscogsHttpError(503);
    };
    const m = new SyncManager(() => d);
    await m.start('Wax_Co');
    expect(m.get('Wax_Co')).toMatchObject({ state: 'error', error: "Discogs didn't answer." });
    expect(m.issues()).toMatchObject([{ username: 'Wax_Co', reason: "Discogs didn't answer" }]);
    expect(m.issues()[0].retryAt).toBe(Date.now() + 30_000);

    await jest.advanceTimersByTimeAsync(30_000);
    expect(calls).toBe(2);
    expect(m.issues()[0].retryAt).toBe(Date.now() + 60_000);
    await jest.advanceTimersByTimeAsync(60_000);
    await jest.advanceTimersByTimeAsync(120_000);
    expect(calls).toBe(4);
    expect(m.issues()).toMatchObject([{ retryAt: null }]);
    await jest.advanceTimersByTimeAsync(600_000);
    expect(calls).toBe(4);
  });

  it('does not retry when the session expired, and Cancel drops a pending retry', async () => {
    const d = deps();
    d.fetchPage = async () => {
      throw new AuthExpiredError();
    };
    const m = new SyncManager(() => d);
    await m.start('Wax_Co');
    expect(m.issues()).toMatchObject([{ retryable: false, retryAt: null }]);

    d.fetchPage = async () => {
      throw new DiscogsHttpError(500);
    };
    await m.start('Wax_Co');
    expect(m.issues()[0].retryAt).not.toBeNull();
    m.cancel('Wax_Co');
    expect(m.issues()).toEqual([]);
  });

  it('a successful run clears the issue', async () => {
    const d = deps();
    d.fetchPage = async () => {
      throw new NetworkError();
    };
    const m = new SyncManager(() => d);
    await m.start('Wax_Co');
    expect(m.issues()[0].reason).toBe("You're offline");
    d.fetchPage = async (_u, page) => ({ listings: [], page, pages: 1, total: 0 });
    await jest.advanceTimersByTimeAsync(30_000);
    expect(m.issues()).toEqual([]);
    expect(m.get('Wax_Co').state).toBe('done');
  });
});
