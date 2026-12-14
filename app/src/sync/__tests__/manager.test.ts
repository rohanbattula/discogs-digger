import { createMemoryStore } from '../../db/memoryStore';
import { listing, seller } from '../../db/testing';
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
