import type { CrateItem } from '../../db';
import type { FxRates } from '../../fx/rates';
import { listing } from '../../db/testing';
import type { ListingStatus } from '../../model/types';
import { groupBySeller, isUnavailable, subtotal } from '../group';
import { runStatusChecks } from '../statusChecks';

const item = (id: number, seller: string, addedAt: string, over = {}): CrateItem => ({
  listingId: id,
  seller,
  addedAt,
  listing: listing(id, { seller, ...over }),
});
const rates: FxRates = { base: 'USD', date: 'd', fetchedAt: 0, rates: { USD: 1, EUR: 0.5 } };
const none = new Map<number, ListingStatus>();

describe('groupBySeller', () => {
  it('orders sellers by their newest crated record', () => {
    const g = groupBySeller([item(1, 'a', '2026-01-01'), item(2, 'b', '2026-01-03'), item(3, 'a', '2026-01-02')]);
    expect(g.map((x) => x.seller)).toEqual(['b', 'a']);
    expect(g[1].items.map((i) => i.listingId)).toEqual([3, 1]);
  });
});

describe('subtotal', () => {
  it('is exact in the user currency and approximate when converted', () => {
    const usd = [item(1, 'a', '2026-01-01', { price: 10, currency: 'USD' })];
    expect(subtotal(usd, none, 'USD', rates)).toBe('$10');
    const eur = [item(1, 'a', '2026-01-01', { price: 10, currency: 'EUR' })];
    expect(subtotal(eur, none, 'USD', rates)).toBe('≈$20');
  });
  it('leaves out sold items and is null without rates', () => {
    const items = [item(1, 'a', '2026-01-01', { price: 10, currency: 'USD' }), item(2, 'a', '2026-01-01', { price: 5, currency: 'USD' })];
    expect(subtotal(items, new Map([[2, 'sold']]), 'USD', rates)).toBe('$10');
    expect(subtotal([item(3, 'a', 'x', { currency: 'EUR' })], none, 'USD', null)).toBeNull();
    expect(subtotal(items, new Map([[1, 'sold'], [2, 'removed']]), 'USD', rates)).toBeNull();
  });
});

describe('isUnavailable', () => {
  it('prefers a fresh check over the snapshot', () => {
    const sold = item(1, 'a', 'x', { status: 'sold' });
    expect(isUnavailable(sold, none)).toBe(true);
    expect(isUnavailable(sold, new Map([[1, 'for_sale']]))).toBe(false);
  });
});

describe('runStatusChecks', () => {
  it('checks in order, reports results and skips failures', async () => {
    const seen: [number, ListingStatus][] = [];
    await runStatusChecks({
      ids: [3, 2, 1],
      concurrency: 1,
      signal: new AbortController().signal,
      check: async (id) => {
        if (id === 2) throw new Error('x');
        return id === 3 ? 'sold' : 'for_sale';
      },
      onResult: (id, s) => seen.push([id, s]),
    });
    expect(seen).toEqual([[3, 'sold'], [1, 'for_sale']]);
  });
  it('reports a failed check so the screen can offer a retry (NFR-14)', async () => {
    const failed: number[] = [];
    await runStatusChecks({
      ids: [1, 2],
      concurrency: 1,
      signal: new AbortController().signal,
      check: async (id) => {
        if (id === 2) throw new Error('offline');
        return 'for_sale';
      },
      onResult: () => {},
      onError: (id) => failed.push(id),
    });
    expect(failed).toEqual([2]);
  });
  it('stops when aborted', async () => {
    const ac = new AbortController();
    const seen: number[] = [];
    await runStatusChecks({
      ids: [1, 2, 3],
      concurrency: 1,
      signal: ac.signal,
      check: async () => {
        ac.abort();
        return 'for_sale';
      },
      onResult: (id) => seen.push(id),
    });
    expect(seen).toEqual([]);
  });
});
