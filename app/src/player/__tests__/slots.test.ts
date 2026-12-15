import { assignSlots, initialSlots, markFailed, markWarm } from '../slots';

describe('slots', () => {
  it('loads the current video on the active player and buffers the next on the other', () => {
    const s = assignSlots(initialSlots, 'a', 'b');
    expect(s).toMatchObject({ active: 0, vid: ['a', 'b'], phase: ['idle', 'warming'] });
  });

  it('waits to buffer while nothing is requested', () => {
    expect(assignSlots(initialSlots, 'a', null)).toMatchObject({ vid: ['a', null], phase: ['idle', 'idle'] });
  });

  it('swaps players when the next video is warm', () => {
    const warm = markWarm(assignSlots(initialSlots, 'a', 'b'), 1);
    const s = assignSlots(warm, 'b', 'c');
    expect(s.active).toBe(1);
    expect(s.vid).toEqual(['c', 'b']);
    expect(s.phase).toEqual(['warming', 'idle']);
  });

  it('loads on the active player when the next video is not warm', () => {
    const s = assignSlots(assignSlots(initialSlots, 'a', 'b'), 'b', null);
    expect(s.active).toBe(0);
    expect(s.vid[0]).toBe('b');
  });

  it('does not swap to a video that failed', () => {
    const failed = markFailed(assignSlots(initialSlots, 'a', 'b'), 1);
    expect(assignSlots(failed, 'a', 'b')).toBe(failed);
    expect(assignSlots(failed, 'b', null).active).toBe(0);
  });

  it('returns the same state when nothing changes', () => {
    const s = assignSlots(initialSlots, 'a', 'b');
    expect(assignSlots(s, 'a', 'b')).toBe(s);
  });
});
