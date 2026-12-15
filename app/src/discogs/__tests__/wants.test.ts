import type { DiscogsClient } from '../client';
import { addWant, isFresh, loadWantIds, parseWantIds, removeWant, WANTS_MAX_AGE_MS, type WantsKv } from '../wants';

function memoryKv(): WantsKv & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getKv: async (k) => data.get(k) ?? null, setKv: async (k, v) => void data.set(k, v) };
}

function clientWith(pages: unknown[]) {
  const getJson = jest.fn(async (path: string) => pages[Number(/&page=(\d+)/.exec(path)?.[1] ?? 1) - 1]);
  const request = jest.fn(async () => ({}));
  return { client: { getJson, request } as unknown as DiscogsClient, getJson, request };
}

describe('wantlist ids', () => {
  it('reads every page of wants', async () => {
    const { client, getJson } = clientWith([
      { pagination: { pages: 2 }, wants: [{ id: 1 }, { id: 2, basic_information: { id: 22 } }] },
      { pagination: { pages: 2 }, wants: [{ id: 3 }] },
    ]);
    const w = await loadWantIds(memoryKv(), client, 'me', 1000);
    expect(w.ids).toEqual([1, 22, 3]);
    expect(getJson).toHaveBeenCalledTimes(2);
  });

  it('refreshes at most daily', async () => {
    const kv = memoryKv();
    const { client, getJson } = clientWith([{ pagination: { pages: 1 }, wants: [{ id: 1 }] }]);
    await loadWantIds(kv, client, 'me', 1000);
    await loadWantIds(kv, client, 'me', 1000 + WANTS_MAX_AGE_MS - 1);
    expect(getJson).toHaveBeenCalledTimes(1);
    await loadWantIds(kv, client, 'me', 1000 + WANTS_MAX_AGE_MS);
    expect(getJson).toHaveBeenCalledTimes(2);
  });

  it('falls back to the stale copy when Discogs is unreachable', async () => {
    const kv = memoryKv();
    kv.data.set('wants.v1:me', JSON.stringify({ fetchedAt: 0, ids: [5] }));
    const client = { getJson: jest.fn().mockRejectedValue(new Error('offline')), request: jest.fn() } as unknown as DiscogsClient;
    expect((await loadWantIds(kv, client, 'me', WANTS_MAX_AGE_MS * 3)).ids).toEqual([5]);
  });

  it('throws with nothing stored and no network', async () => {
    const client = { getJson: jest.fn().mockRejectedValue(new Error('offline')), request: jest.fn() } as unknown as DiscogsClient;
    await expect(loadWantIds(memoryKv(), client, 'me')).rejects.toThrow('offline');
  });

  it('adds with PUT and removes with DELETE, keeping the stored ids in step', async () => {
    const kv = memoryKv();
    kv.data.set('wants.v1:me', JSON.stringify({ fetchedAt: 10, ids: [1] }));
    const { client, request } = clientWith([]);
    await addWant(kv, client, 'me', 2);
    expect(request).toHaveBeenLastCalledWith('/users/me/wants/2', { method: 'PUT' });
    expect(parseWantIds(kv.data.get('wants.v1:me') ?? null)).toEqual({ fetchedAt: 10, ids: [1, 2] });
    await removeWant(kv, client, 'me', 1);
    expect(request).toHaveBeenLastCalledWith('/users/me/wants/1', { method: 'DELETE' });
    expect(parseWantIds(kv.data.get('wants.v1:me') ?? null)?.ids).toEqual([2]);
  });

  it('rejects malformed stored values', () => {
    expect(parseWantIds('nope')).toBeNull();
    expect(parseWantIds('{"fetchedAt":"x","ids":[]}')).toBeNull();
    expect(isFresh({ fetchedAt: 5, ids: [] }, 4)).toBe(false);
  });
});
