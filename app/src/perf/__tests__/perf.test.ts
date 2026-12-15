import { PerfLog } from '../perf';

function clock() {
  let t = 0;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('PerfLog', () => {
  it('measures from a mark and records the entry', () => {
    const c = clock();
    const log = new PerfLog(c.now);
    log.mark('home');
    c.advance(182);
    expect(log.measure('Home render', 'home', 'render')).toBe(182);
    expect(log.getEntries()[0]).toMatchObject({ name: 'Home render', kind: 'render', ms: 182 });
  });
  it('returns null for an unknown mark and records nothing', () => {
    const log = new PerfLog(clock().now);
    expect(log.measure('x', 'missing')).toBeNull();
    expect(log.getEntries()).toHaveLength(0);
  });
  it('keeps newest first and caps the list', () => {
    const log = new PerfLog(clock().now);
    for (let i = 0; i < 60; i++) log.record(`e${i}`, i);
    expect(log.getEntries()).toHaveLength(50);
    expect(log.getEntries()[0].name).toBe('e59');
  });
  it('times async work, including failures', async () => {
    const c = clock();
    const log = new PerfLog(c.now);
    await log.time('ok', 'fetch', async () => c.advance(40));
    await expect(
      log.time('bad', 'fetch', async () => {
        c.advance(10);
        throw new Error('x');
      }),
    ).rejects.toThrow('x');
    expect(log.getEntries().map((e) => [e.name, e.ms])).toEqual([
      ['bad', 10],
      ['ok', 40],
    ]);
  });
  it('notifies subscribers with a new array identity, after the call returns', async () => {
    const log = new PerfLog(clock().now);
    const seen = jest.fn();
    log.subscribe(seen);
    const before = log.getEntries();
    log.record('a', 1);
    log.record('b', 2);
    expect(seen).not.toHaveBeenCalled(); // never inside a render
    await Promise.resolve();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(log.getEntries()).not.toBe(before);
  });
});
