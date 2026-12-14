import { createContext, createElement, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { defaultStore, getRates, getUserCurrency, setUserCurrency, type FxRates } from './rates';

interface FxValue {
  rates: FxRates | null;
  currency: string;
  setCurrency(c: string): Promise<void>;
}

const FxContext = createContext<FxValue | null>(null);

/**
 * Daily rates plus the user's currency, loaded once for the whole app so
 * Settings and every screen see the same currency (one source of truth).
 * Fetches only when the cache is a day old.
 */
export function FxProvider({ children }: PropsWithChildren) {
  const [rates, setRates] = useState<FxRates | null>(null);
  const [currency, setCurrencyState] = useState('USD');

  useEffect(() => {
    let live = true;
    const store = defaultStore();
    getUserCurrency(store).then((c) => live && setCurrencyState(c));
    getRates({ fetch: (u) => fetch(u), store }).then((r) => live && setRates(r));
    return () => {
      live = false;
    };
  }, []);

  const setCurrency = useCallback(async (c: string) => {
    const next = c.trim().toUpperCase();
    const previous = currency;
    setCurrencyState(next); // optimistic (NFR-8.3)
    try {
      await setUserCurrency(defaultStore(), next);
    } catch (e) {
      setCurrencyState(previous);
      throw e;
    }
  }, [currency]);

  const value = useMemo(() => ({ rates, currency, setCurrency }), [rates, currency, setCurrency]);
  return createElement(FxContext.Provider, { value }, children);
}

export function useFx(): FxValue {
  const v = useContext(FxContext);
  if (!v) throw new Error('useFx must be used inside FxProvider');
  return v;
}
