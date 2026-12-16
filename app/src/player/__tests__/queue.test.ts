import {
  buildQueue,
  formatTime,
  listingToQueueItems,
  listingsToQueue,
  moveRecord,
  nextIndex,
  nextReleaseIndex,
  previousAction,
  releaseCount,
  removeItem,
  reorderUpcoming,
  shuffleByRelease,
  skimStartSeconds,
  stallWait,
} from '../queue';
import { keys, listing, seq } from '../__fixtures__/testListings';

const a = listing(1, ['a1', 'a2', 'a3']);
const b = listing(2, ['b1', 'b2']);
const c = listing(3, ['c1']);
const items = listingsToQueue([a, b, c]);

describe('listingToQueueItems', () => {
  it('makes one item per video, in order, with track positions', () => {
    const got = listingToQueueItems(a);
    expect(keys(got)).toEqual(['1:a1', '1:a2', '1:a3']);
    expect(got.map((i) => [i.trackIndex, i.trackCount])).toEqual([[0, 3], [1, 3], [2, 3]]);
    expect(got[0]).toMatchObject({ listingId: 1, releaseId: 10, seller: 's', price: 10, currency: 'EUR' });
  });

  it('gives nothing for a listing without release details or videos', () => {
    expect(listingToQueueItems(listing(9, [], { release: null }))).toEqual([]);
    expect(listingToQueueItems(listing(9, []))).toEqual([]);
  });
});

describe('listingsToQueue', () => {
  it('concatenates listings and skips ones marked no audio', () => {
    expect(keys(listingsToQueue([a, listing(4, ['x'], { noAudio: true }), c]))).toEqual(['1:a1', '1:a2', '1:a3', '3:c1']);
  });
});

describe('shuffle', () => {
  it('keeps each release together and in track order', () => {
    const out = shuffleByRelease(items, seq(0, 0));
    expect(out).toHaveLength(items.length);
    const order = out.map((i) => i.listingId);
    // contiguous runs
    expect(order.join('').replace(/(\d)\1+/g, '$1')).toHaveLength(3);
    const aTracks = out.filter((i) => i.listingId === 1).map((i) => i.video.id);
    expect(aTracks).toEqual(['a1', 'a2', 'a3']);
  });

  it('is a permutation and does not change the input', () => {
    const before = keys(items);
    const out = shuffleByRelease(items, seq(0.1, 0.9));
    expect(keys(out).sort()).toEqual([...before].sort());
    expect(keys(items)).toEqual(before);
  });

  it('buildQueue leaves order alone when not shuffling', () => {
    expect(keys(buildQueue(items, false))).toEqual(keys(items));
  });
});

describe('reorderUpcoming', () => {
  const all = listingsToQueue([a, b, c, listing(4, ['d1'])]);

  it('keeps played items and the rest of the current record in place when shuffling', () => {
    const out = reorderUpcoming(all, 1, all, true, seq(0));
    expect(keys(out).slice(0, 3)).toEqual(['1:a1', '1:a2', '1:a3']);
    expect(keys(out).sort()).toEqual(keys(all).sort());
  });

  it('restores original order for what is left when shuffle turns off', () => {
    const shuffled = reorderUpcoming(all, 0, all, true, seq(0));
    const back = reorderUpcoming(shuffled, 0, all, false);
    expect(keys(back)).toEqual(keys(all));
  });
});

describe('navigation', () => {
  it('nextIndex stops at the end', () => {
    expect(nextIndex(items, 0)).toBe(1);
    expect(nextIndex(items, items.length - 1)).toBeNull();
  });

  it('nextReleaseIndex skips the rest of the record', () => {
    expect(nextReleaseIndex(items, 0)).toBe(3);
    expect(nextReleaseIndex(items, 2)).toBe(3);
    expect(nextReleaseIndex(items, 3)).toBe(5);
    expect(nextReleaseIndex(items, 5)).toBeNull();
  });

  it('previous restarts after 3 seconds, else goes back', () => {
    expect(previousAction(4, 3.5)).toEqual({ type: 'restart' });
    expect(previousAction(4, 3)).toEqual({ type: 'index', index: 3 });
    expect(previousAction(0, 1)).toEqual({ type: 'restart' });
  });
});

describe('removeItem', () => {
  it('points at what followed the removed current item', () => {
    expect(removeItem(items, 1, '1:a2')).toMatchObject({ index: 1 });
    expect(keys(removeItem(items, 1, '1:a2').items)).not.toContain('1:a2');
  });
  it('shifts the index when an earlier item goes', () => {
    expect(removeItem(items, 3, '1:a1').index).toBe(2);
  });
  it('leaves the index when a later item goes', () => {
    expect(removeItem(items, 1, '3:c1').index).toBe(1);
  });
  it('clamps at the end and reports an empty queue as -1', () => {
    expect(removeItem(items, 5, '3:c1').index).toBe(4);
    expect(removeItem(items.slice(0, 1), 0, '1:a1').index).toBe(-1);
  });
  it('ignores unknown keys', () => {
    expect(removeItem(items, 2, 'zzz')).toEqual({ items, index: 2 });
  });
});

describe('helpers', () => {
  it('counts records', () => expect(releaseCount(items)).toBe(3));
  it('computes skim start', () => {
    expect(skimStartSeconds(300, 30)).toBe(90);
    expect(skimStartSeconds(0, 30)).toBe(0);
    expect(skimStartSeconds(100, 150)).toBe(100);
  });
  it('gives a video that never starts 15 s in front and 5 s away', () => {
    const load = { away: false, started: false, answered: false, loadingForMs: 0 };
    expect(stallWait(load)).toBe(15000);
    expect(stallWait({ ...load, away: true })).toBe(5000);
    // Leaving 3 s into a load leaves 2 s; coming back keeps the time spent.
    expect(stallWait({ ...load, away: true, loadingForMs: 3000 })).toBe(2000);
    expect(stallWait({ ...load, loadingForMs: 6000 })).toBe(9000);
    expect(stallWait({ ...load, away: true, loadingForMs: 8000 })).toBe(0);
  });
  it('keeps the long wait away once the player answers or the track has played', () => {
    const away = { away: true, started: false, answered: false, loadingForMs: 6000 };
    expect(stallWait({ ...away, answered: true })).toBe(9000);
    expect(stallWait({ ...away, started: true })).toBe(9000);
  });
  it('formats time', () => {
    expect(formatTime(187.9)).toBe('3:07');
    expect(formatTime(-4)).toBe('0:00');
    expect(formatTime(NaN)).toBe('0:00');
  });
});

describe('moveRecord', () => {
  it('reorders whole records after the current one', () => {
    const items = listingsToQueue([listing(1, ['a1', 'a2']), listing(2, ['b1']), listing(3, ['c1', 'c2'])]);
    expect(moveRecord(items, 0, 1, 0).map((i) => i.key)).toEqual(['1:a1', '1:a2', '3:c1', '3:c2', '2:b1']);
    expect(moveRecord(items, 0, 0, 5)).toBe(items);
  });
});
