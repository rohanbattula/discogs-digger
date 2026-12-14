// Daily exchange rates for approximate converted prices (DECISIONS: "Exchange rates").

export const RATES_URL = 'https://api.frankfurter.dev/v1/latest?base=USD';
const DAY_MS = 24 * 60 * 60 * 1000;
const RATES_KEY = 'fx.rates';
const CURRENCY_KEY = 'fx.currency';

export interface FxRates {
  base: 'USD';
  /** The rates' own date, as the feed reports it (YYYY-MM-DD). */
  date: string;
  /** When this phone fetched them (ms since epoch). */
  fetchedAt: number;
  /** Units of each currency per 1 USD, USD included. */
  rates: Record<string, number>;
}

/** The slice of expo-sqlite/kv-store that is used here. */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export type FetchLike = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export interface FxDeps {
  fetch: FetchLike;
  store: KeyValueStore;
  now?: () => number;
}

export function defaultStore(): KeyValueStore {
  // Loaded on demand so tests and web builds that inject a store never touch SQLite.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('expo-sqlite/kv-store');
  return mod.default ?? mod.Storage;
}

export function parseRates(body: unknown, fetchedAt: number): FxRates | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { date?: unknown; rates?: unknown };
  if (typeof b.date !== 'string' || !b.rates || typeof b.rates !== 'object') return null;
  const rates: Record<string, number> = { USD: 1 };
  for (const [k, v] of Object.entries(b.rates as Record<string, unknown>)) {
    if (typeof v === 'number' && v > 0 && Number.isFinite(v)) rates[k.toUpperCase()] = v;
  }
  if (Object.keys(rates).length < 2) return null;
  return { base: 'USD', date: b.date, fetchedAt, rates };
}

export async function loadCachedRates(store: KeyValueStore): Promise<FxRates | null> {
  try {
    const raw = await store.getItem(RATES_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as FxRates;
    if (v && v.base === 'USD' && v.rates && typeof v.fetchedAt === 'number') return v;
  } catch {
    // A corrupt cache is the same as no cache.
  }
  return null;
}

/**
 * Returns cached rates, fetching new ones when the cache is older than a day.
 * If the fetch fails the stale cache is returned (null when there is none).
 */
export async function getRates(deps: FxDeps): Promise<FxRates | null> {
  const now = (deps.now ?? Date.now)();
  const cached = await loadCachedRates(deps.store);
  if (cached && now - cached.fetchedAt < DAY_MS) return cached;
  try {
    const res = await deps.fetch(RATES_URL);
    if (!res.ok) return cached;
    const fresh = parseRates(await res.json(), now);
    if (!fresh) return cached;
    await deps.store.setItem(RATES_KEY, JSON.stringify(fresh));
    return fresh;
  } catch {
    return cached;
  }
}

/** Null when either currency is unknown to the rates. */
export function convert(
  amount: number,
  from: string,
  to: string,
  rates: FxRates | null,
): number | null {
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  if (f === t) return amount;
  if (!rates) return null;
  const rf = rates.rates[f];
  const rt = rates.rates[t];
  if (!rf || !rt) return null;
  return (amount / rf) * rt;
}

const SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CAD: 'CA$',
  AUD: 'A$',
  NZD: 'NZ$',
  CHF: 'CHF ',
  SEK: 'SEK ',
  NOK: 'NOK ',
  DKK: 'DKK ',
  MXN: 'MX$',
  BRL: 'R$',
  ZAR: 'R ',
  KRW: '₩',
};

export function currencySymbol(currency: string): string {
  const c = currency.toUpperCase();
  return SYMBOLS[c] ?? `${c} `;
}

function formatNumber(amount: number, currency: string): string {
  const whole = currency.toUpperCase() === 'JPY' || currency.toUpperCase() === 'KRW';
  const rounded = whole || Math.abs(amount) >= 100 ? Math.round(amount) : Math.round(amount * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2);
}

/** "$12.50" */
export function formatPrice(amount: number, currency: string): string {
  return `${currencySymbol(currency)}${formatNumber(amount, currency)}`;
}

/** "≈$12.50", or the plain price when no conversion is possible or needed. */
export function formatConverted(
  amount: number,
  from: string,
  to: string,
  rates: FxRates | null,
): string {
  if (from.toUpperCase() === to.toUpperCase()) return formatPrice(amount, from);
  const c = convert(amount, from, to, rates);
  return c === null ? formatPrice(amount, from) : `≈${formatPrice(c, to)}`;
}

export async function getUserCurrency(store: KeyValueStore): Promise<string> {
  try {
    const v = await store.getItem(CURRENCY_KEY);
    if (v && /^[A-Z]{3}$/.test(v)) return v;
  } catch {
    // Fall through to the default.
  }
  return 'USD';
}

export async function setUserCurrency(store: KeyValueStore, currency: string): Promise<void> {
  const c = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) throw new Error(`Invalid currency code: ${currency}`);
  await store.setItem(CURRENCY_KEY, c);
}
