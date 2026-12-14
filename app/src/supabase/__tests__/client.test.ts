import { createReleaseLookup, ReleaseRow, RpcFn } from '../client';

const row = (id: number): ReleaseRow => ({
  id,
  title: `t${id}`,
  artists: 'a',
  year: 2000,
  country: 'DE',
  labels: [{ name: 'L', catno: 'C1' }],
  styles: [1],
  format_descriptions: ['12"'],
  video_ids: [],
  video_titles: [],
  master_id: null,
});

const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i);

describe('createReleaseLookup', () => {
  it('splits ids into chunks of 500 and returns a Map by id', async () => {
    const sizes: number[] = [];
    const rpc: RpcFn = async (fn, args) => {
      expect(fn).toBe('get_releases');
      const ids = args.ids as number[];
      sizes.push(ids.length);
      return { data: ids.map(row), error: null };
    };
    const map = await createReleaseLookup({ rpc })(range(1200));
    expect(sizes.sort((a, b) => b - a)).toEqual([500, 500, 200]);
    expect(map.size).toBe(1200);
    expect(map.get(777)?.title).toBe('t777');
  });

  it('dedupes ids and skips the call for an empty list', async () => {
    const rpc = jest.fn<ReturnType<RpcFn>, Parameters<RpcFn>>(async (_f, a) => ({
      data: (a.ids as number[]).map(row),
      error: null,
    }));
    const lookup = createReleaseLookup({ rpc });
    expect((await lookup([1, 1, 2])).size).toBe(2);
    expect(rpc).toHaveBeenCalledTimes(1);
    rpc.mockClear();
    expect((await lookup([])).size).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('runs at most 4 chunks at a time', async () => {
    let inFlight = 0;
    let peak = 0;
    const rpc: RpcFn = async (_f, args) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return { data: (args.ids as number[]).map(row), error: null };
    };
    const map = await createReleaseLookup({ rpc, chunkSize: 10 })(range(100));
    expect(map.size).toBe(100);
    expect(peak).toBe(4);
  });

  it('retries a failing chunk with backoff, then succeeds', async () => {
    let calls = 0;
    const rpc: RpcFn = async (_f, args) => {
      calls++;
      if (calls <= 2) return { data: null, error: { message: 'boom' } };
      return { data: (args.ids as number[]).map(row), error: null };
    };
    const sleeps: number[] = [];
    const map = await createReleaseLookup({
      rpc,
      sleep: async (ms) => void sleeps.push(ms),
      random: () => 1,
      backoffBaseMs: 100,
    })([1, 2, 3]);
    expect(calls).toBe(3);
    expect(sleeps).toEqual([100, 200]);
    expect(map.size).toBe(3);
  });

  it('retries when the rpc throws, and gives up after the retry limit', async () => {
    const rpc = jest.fn<ReturnType<RpcFn>, Parameters<RpcFn>>(async () => {
      throw new Error('network');
    });
    await expect(
      createReleaseLookup({ rpc, retries: 2, sleep: async () => {} })([1]),
    ).rejects.toThrow('network');
    expect(rpc).toHaveBeenCalledTimes(3);
  });
});
