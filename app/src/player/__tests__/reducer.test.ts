import { initialPlayerState, playerReducer, type PlayerAction, type PlayerState } from '../reducer';
import { listingsToQueue } from '../queue';
import { keys, listing, seq } from '../__fixtures__/testListings';

const items = listingsToQueue([listing(1, ['a1', 'a2']), listing(2, ['b1', 'b2', 'b3']), listing(3, ['c1'])]);
const run = (s: PlayerState, ...as: PlayerAction[]) => as.reduce(playerReducer, s);
const loaded = run(initialPlayerState, { type: 'load', items, shuffle: false });

describe('playerReducer', () => {
  it('loads and starts loading the first item', () => {
    expect(loaded).toMatchObject({ index: 0, playing: true, loading: true });
    expect(loaded.items).toHaveLength(6);
  });

  it('starts at a chosen item', () => {
    const s = run(initialPlayerState, { type: 'load', items, startKey: '2:b2', shuffle: false });
    expect(s.items[s.index].key).toBe('2:b2');
  });

  it('shuffled load leads with the chosen record and keeps records together', () => {
    const s = run(initialPlayerState, { type: 'load', items, startKey: '2:b2', shuffle: true, rng: seq(0.3, 0.6) });
    expect(s.items[s.index].key).toBe('2:b2');
    expect(keys(s.items).slice(0, 3)).toEqual(['2:b1', '2:b2', '2:b3']);
    expect(keys(s.original)).toEqual(keys(items));
  });

  it('an empty load clears the queue', () => {
    expect(run(loaded, { type: 'load', items: [], shuffle: false })).toMatchObject({ index: -1, items: [], playing: false });
  });

  it('next and nextRelease move and mark loading', () => {
    const s = run(loaded, { type: 'started' }, { type: 'next' });
    expect(s).toMatchObject({ index: 1, loading: true });
    expect(run(loaded, { type: 'nextRelease' }).index).toBe(2);
  });

  it('stops on the last item instead of wrapping', () => {
    const last = run(loaded, { type: 'goto', index: 5 }, { type: 'started' }, { type: 'next' });
    expect(last).toMatchObject({ index: 5, playing: false, loading: false });
  });

  it('jumps by key and ignores unknown keys', () => {
    expect(run(loaded, { type: 'jump', key: '3:c1' }).index).toBe(5);
    expect(run(loaded, { type: 'jump', key: 'nope' })).toBe(loaded);
  });

  it('removing the current item moves on to the one that followed', () => {
    const s = run(loaded, { type: 'remove', key: '1:a1' });
    expect(s.items[s.index].key).toBe('1:a2');
    expect(s.loading).toBe(true);
    expect(s.startCount).toBeGreaterThan(loaded.startCount);
  });

  it('removing the last item while it plays stops playback', () => {
    const s = run(loaded, { type: 'goto', index: 5 }, { type: 'remove', key: '3:c1' });
    expect(s.playing).toBe(false);
    expect(s.items).toHaveLength(5);
  });

  it('removing the only item empties the queue', () => {
    const one = run(initialPlayerState, { type: 'load', items: items.slice(0, 1), shuffle: false }, { type: 'remove', key: '1:a1' });
    expect(one).toMatchObject({ index: -1, items: [], playing: false });
  });

  it('removing an earlier item keeps the current one current', () => {
    const s = run(loaded, { type: 'goto', index: 3 }, { type: 'remove', key: '1:a1' });
    expect(s.items[s.index].key).toBe('2:b2');
    expect(s.loading).toBe(true);
  });

  it('pause, play, started and buffering', () => {
    let s = run(loaded, { type: 'started' });
    expect(s.loading).toBe(false);
    s = run(s, { type: 'buffering' });
    expect(s.loading).toBe(true);
    s = run(s, { type: 'pause' });
    expect(s.playing).toBe(false);
    expect(run(s, { type: 'buffering' }).loading).toBe(true);
    expect(run(s, { type: 'play' }).playing).toBe(true);
    expect(run(initialPlayerState, { type: 'play' }).playing).toBe(false);
  });

  it('toggling shuffle mid-queue leaves the current record and played items alone', () => {
    const s = run(loaded, { type: 'goto', index: 3 }, { type: 'shuffle', on: true, rng: seq(0) });
    expect(keys(s.items).slice(0, 5)).toEqual(['1:a1', '1:a2', '2:b1', '2:b2', '2:b3']);
    const off = run(s, { type: 'shuffle', on: false });
    expect(keys(off.items)).toEqual(keys(items));
  });

  it('keeps video mode and skim across a new load and clear', () => {
    const s = run(loaded, { type: 'videoMode', on: true }, { type: 'skim', on: true }, { type: 'clear' });
    expect(s).toMatchObject({ videoMode: true, skim: true, items: [], index: -1 });
  });

  it('removing a release drops all its items and moves on when it was playing', () => {
    const s = run(loaded, { type: 'started' }, { type: 'removeRelease', releaseId: 10 });
    expect(keys(s.items)).toEqual(['2:b1', '2:b2', '2:b3', '3:c1']);
    expect(s).toMatchObject({ index: 0, playing: true, loading: true });
  });

  it('removing a queued release leaves the current track alone', () => {
    const s = run(loaded, { type: 'goto', index: 1 }, { type: 'removeRelease', releaseId: 20 });
    expect(keys(s.items)).toEqual(['1:a1', '1:a2', '3:c1']);
    expect(s.items[s.index].key).toBe('1:a2');
  });

  it('removing the last release leaves nothing to play', () => {
    const s = run(loaded, { type: 'goto', index: 5 }, { type: 'removeListing', listingId: 3 });
    expect(s).toMatchObject({ index: 4, playing: false });
  });

  it('repeat wraps to the first item at the end', () => {
    const s = run(loaded, { type: 'repeat', on: true }, { type: 'goto', index: 5 }, { type: 'next' });
    expect(s).toMatchObject({ index: 0, playing: true });
  });

  it('moves an up-next record', () => {
    const s = run(loaded, { type: 'moveRecord', from: 1, to: 0 });
    expect(keys(s.items)).toEqual(['1:a1', '1:a2', '3:c1', '2:b1', '2:b2', '2:b3']);
  });

  it('a load can start with skim on and remembers its source', () => {
    const s = run(initialPlayerState, { type: 'load', items, shuffle: false, skim: true, source: 'Dub' });
    expect(s).toMatchObject({ skim: true, source: 'Dub' });
  });

  it('append adds new records at the end without disturbing what plays', () => {
    const first = listingsToQueue([listing(1, ['a1'])]);
    const more = listingsToQueue([listing(1, ['a1']), listing(2, ['b1'])]);
    const s = run(initialPlayerState, { type: 'load', items: first, shuffle: false }, { type: 'append', items: more });
    expect(keys(s.items)).toEqual(['1:a1', '2:b1']);
    expect(s).toMatchObject({ index: 0, playing: true });
    expect(run(initialPlayerState, { type: 'append', items: more }).items).toEqual([]);
  });

  it('additions meant for an earlier queue are dropped', () => {
    const first = listingsToQueue([listing(1, ['a1'])]);
    const other = listingsToQueue([listing(9, ['z1'])]);
    const s = run(
      initialPlayerState,
      { type: 'load', items: first, shuffle: false, queue: 1 },
      { type: 'load', items: other, shuffle: false, queue: 2 },
      { type: 'append', items: listingsToQueue([listing(2, ['b1'])]), queue: 1 },
    );
    expect(keys(s.items)).toEqual(['9:z1']);
  });

  it('a queue that ran out carries on when more items arrive', () => {
    const first = listingsToQueue([listing(1, ['a1'])]);
    const ended = run(initialPlayerState, { type: 'load', items: first, shuffle: false, queue: 1 }, { type: 'next' });
    expect(ended).toMatchObject({ playing: false, atEnd: true, index: 0 });
    const s = run(ended, { type: 'append', items: listingsToQueue([listing(2, ['b1'])]), queue: 1 });
    expect(s).toMatchObject({ index: 1, playing: true, loading: true, atEnd: false });
    expect(s.startCount).toBe(ended.startCount + 1);
    // Paused by the user at the end: an addition doesn't start it.
    const paused = run(ended, { type: 'pause' }, { type: 'append', items: listingsToQueue([listing(2, ['b1'])]) });
    expect(paused).toMatchObject({ index: 0, playing: false });
  });

  it('play at the end plays the last item again', () => {
    const s = run(loaded, { type: 'goto', index: 5 }, { type: 'next' }, { type: 'play' });
    expect(s).toMatchObject({ index: 5, playing: true, atEnd: false });
  });

  it('applies forLoad only while that load is current', () => {
    const token = loaded.startCount;
    expect(run(loaded, { type: 'forLoad', load: token, action: { type: 'next' } }).index).toBe(1);
    const moved = run(loaded, { type: 'next' });
    expect(run(moved, { type: 'forLoad', load: token, action: { type: 'next' } })).toBe(moved);
  });

  it('never reuses a load token, across clear and a new queue', () => {
    const tokens = new Set<number>();
    let s = loaded;
    for (const a of [
      { type: 'next' },
      { type: 'remove', key: '1:a2' },
      { type: 'removeRelease', releaseId: 20 },
      { type: 'clear' },
      { type: 'load', items, shuffle: false },
      { type: 'goto', index: 5 },
      { type: 'remove', key: '3:c1' },
    ] as PlayerAction[]) {
      tokens.add(s.startCount);
      const before = s;
      s = playerReducer(s, a);
      // Whenever the current item changes, so does the token.
      if (before.items[before.index]?.key !== s.items[s.index]?.key) expect(s.startCount).not.toBe(before.startCount);
    }
    expect(tokens.has(s.startCount)).toBe(false);
  });
});
