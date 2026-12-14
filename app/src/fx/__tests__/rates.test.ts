import {
  RATES_URL,
  convert,
  formatConverted,
  formatPrice,
  getRates,
  getUserCurrency,
  setUserCurrency,
  type KeyValueStore,
} from '../rates';

function fakeStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => void data.set(k, v),
  };
}

const body = { amount: 1, base: 'USD', date: '2026-12-14', rates: { EUR: 0.8, GBP: 0.5, JPY: 150 } };
const okFetch = () => jest.fn(async (_u: string) => ({ ok: true, json: async () => body }));

describe('getRates', () => {
  it('fetches, caches and reuses within a day', async () => {
    const store = fakeStore();
    const fetch = okFetch();
    let t = 1_000_000;
    const deps = { fetch, store, now: () => t };
    const a = await getRates(deps);
    expect(fetch).toHaveBeenCalledWith(RATES_URL);
    expect(a?.rates.USD).toBe(1);
    expect(a?.date).toBe('2026-12-14');
    t += 60 * 60 * 1000;
    await getRates(deps);
    expect(fetch).toHaveBeenCalledTimes(1);
    t += 24 * 60 * 60 * 1000;
    await getRates(deps);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('falls back to the stale cache when the fetch fails', async () => {
    const store = fakeStore();
    let t = 0;
    await getRates({ fetch: okFetch(), store, now: () => t });
    t = 5 * 24 * 60 * 60 * 1000;
    const bad = jest.fn(async (_u: string) => {
      throw new Error('offline');
    });
    const r = await getRates({ fetch: bad, store, now: () => t });
    expect(r?.rates.EUR).toBe(0.8);
  });

  it('returns null with no cache and a bad response', async () => {
    const r = await getRates({
      fetch: async () => ({ ok: true, json: async () => ({ nope: 1 }) }),
      store: fakeStore(),
    });
    expect(r).toBeNull();
  });
});

describe('convert and format', () => {
  const rates = { base: 'USD' as const, date: 'd', fetchedAt: 0, rates: { USD: 1, EUR: 0.8, GBP: 0.5 } };
  it('converts through USD', () => {
    expect(convert(10, 'USD', 'EUR', rates)).toBeCloseTo(8);
    expect(convert(8, 'EUR', 'GBP', rates)).toBeCloseTo(5);
    expect(convert(8, 'EUR', 'EUR', null)).toBe(8);
  });
  it('is null for unknown currencies or no rates', () => {
    expect(convert(1, 'XXX', 'EUR', rates)).toBeNull();
    expect(convert(1, 'USD', 'EUR', null)).toBeNull();
  });
  it('formats with a tilde only when converted', () => {
    expect(formatConverted(10, 'USD', 'EUR', rates)).toBe('≈€8');
    expect(formatConverted(10, 'EUR', 'EUR', rates)).toBe('€10');
    expect(formatConverted(10, 'XXX', 'EUR', rates)).toBe('XXX 10');
    expect(formatPrice(12.5, 'USD')).toBe('$12.50');
    expect(formatPrice(1234.4, 'USD')).toBe('$1234');
  });
});

describe('user currency', () => {
  it('defaults to USD and persists', async () => {
    const store = fakeStore();
    expect(await getUserCurrency(store)).toBe('USD');
    await setUserCurrency(store, 'eur');
    expect(await getUserCurrency(store)).toBe('EUR');
    await expect(setUserCurrency(store, 'euro')).rejects.toThrow();
  });
});
