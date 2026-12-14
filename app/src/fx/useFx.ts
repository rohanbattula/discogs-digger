import { useCallback, useEffect, useState } from 'react';

import { defaultStore, getRates, getUserCurrency, setUserCurrency, type FxRates } from './rates';

/** Daily rates plus the user's currency. Loads once on mount; fetches only when the cache is a day old. */
export function useFx() {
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
    await setUserCurrency(defaultStore(), c);
    setCurrencyState(c.trim().toUpperCase());
  }, []);

  return { rates, currency, setCurrency };
}
