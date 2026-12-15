import { createMemoryStore } from '../../db/memoryStore';
import { listing } from '../../player/__fixtures__/testListings';
import { createPlayerEvents, createTriage, SOLD_TEXT } from '../triage';
import type { ListingStatus } from '../../model/types';

const flush = () => new Promise((r) => setTimeout(r, 0));

async function setup(status: ListingStatus | Error | null = 'for_sale') {
  const store = createMemoryStore();
  await store.upsertListings([listing(1, ['a', 'b']), listing(2, ['c'])]);
  const calls = { buy: [] as number[], skip: [] as number[], toast: [] as string[], undo: [] as (() => void)[], haptic: 0 };
  const liked = new Set<number>();
  const triage = createTriage({
    store,
    liked,
    checkStatus: async () => {
      if (status instanceof Error) throw status;
      return status;
    },
    openBuy: (id) => calls.buy.push(id),
    skipRelease: (id) => calls.skip.push(id),
    toast: (t, action) => {
      calls.toast.push(t);
      if (action) calls.undo.push(action.onPress);
    },
    haptic: () => void calls.haptic++,
  });
  return { store, calls, liked, triage };
}

describe('triage', () => {
  it('like adds to the Crate at once and unlike removes it', async () => {
    const { store, triage, calls } = await setup();
    triage.like(1);
    expect(triage.isLiked(1)).toBe(true);
    await flush();
    expect((await store.listCrate()).map((c) => c.listingId)).toEqual([1]);
    triage.like(1);
    expect(triage.isLiked(1)).toBe(false);
    await flush();
    expect(await store.listCrate()).toEqual([]);
    expect(calls.haptic).toBe(2);
  });

  it('reverts a like for a listing the phone does not have', async () => {
    const { triage, calls } = await setup();
    triage.like(99);
    await flush();
    expect(triage.isLiked(99)).toBe(false);
    expect(calls.toast).toEqual(["Couldn't add to Crate"]);
  });

  it('pass stores the release and skips it', async () => {
    const { store, triage, calls } = await setup();
    triage.pass(10);
    await flush();
    expect((await store.listPassed()).map((p) => p.releaseId)).toEqual([10]);
    expect(calls.skip).toEqual([10]);
    expect(calls.toast).toEqual(['Passed']);
    expect(calls.haptic).toBe(1);
  });

  it('undoing a pass puts the release back', async () => {
    const { store, triage, calls } = await setup();
    triage.pass(10);
    await flush();
    calls.undo[0]();
    await flush();
    expect(await store.listPassed()).toEqual([]);
  });

  it('buy opens the listing when no status check is due', async () => {
    const { triage, calls } = await setup(null);
    triage.buy(1);
    await flush();
    expect(calls.buy).toEqual([1]);
  });

  it('buy opens the listing when it is still for sale', async () => {
    const { triage, calls } = await setup('for_sale');
    triage.buy(1);
    await flush();
    expect(calls.buy).toEqual([1]);
  });

  it('buy toasts instead of opening when it sold', async () => {
    const { triage, calls } = await setup('sold');
    triage.buy(1);
    await flush();
    expect(calls.buy).toEqual([]);
    expect(calls.toast).toEqual([SOLD_TEXT.sold]);
  });

  it('buy still opens when the check fails', async () => {
    const { triage, calls } = await setup(new Error('offline'));
    triage.buy(1);
    await flush();
    expect(calls.buy).toEqual([1]);
  });
});

describe('player events', () => {
  it('records heard and marks no audio only after every video failed', async () => {
    const store = createMemoryStore();
    await store.upsertListings([listing(1, ['a', 'b'])]);
    const toasts: string[] = [];
    const events = createPlayerEvents({ store, toast: (t) => toasts.push(t) });
    events.onPlayed?.(1, 'a');
    events.onUnplayable?.(1, 'a');
    await flush();
    expect(await store.hasHeard(1, 'a')).toBe(true);
    expect((await store.getListings([1])).get(1)?.noAudio).toBe(false);
    events.onUnplayable?.(1, 'b');
    await flush();
    expect((await store.getListings([1])).get(1)?.noAudio).toBe(true);
    events.onSkipped?.('unavailable');
    expect(toasts).toEqual(['Skipped: video unavailable']);
  });
});
