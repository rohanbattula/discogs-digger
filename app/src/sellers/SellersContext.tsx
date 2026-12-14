import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useReducer } from 'react';

import { useAuth } from '../auth/AuthContext';

export interface Seller {
  username: string;
}

type Action = { type: 'add'; username: string } | { type: 'remove'; username: string } | { type: 'clear' };

export function sellersReducer(state: Seller[], action: Action): Seller[] {
  switch (action.type) {
    case 'add':
      return state.some((s) => s.username.toLowerCase() === action.username.toLowerCase())
        ? state
        : [...state, { username: action.username }];
    case 'remove':
      return state.filter((s) => s.username !== action.username);
    case 'clear':
      return [];
  }
}

interface SellersValue {
  sellers: Seller[];
  addSeller(username: string): void;
  removeSeller(username: string): void;
}

const SellersContext = createContext<SellersValue | null>(null);

// Local state only for now; persistence arrives with the SQLite milestone.
export function SellersProvider({ children }: PropsWithChildren) {
  const [sellers, dispatch] = useReducer(sellersReducer, []);
  const { state } = useAuth();
  const signedOut = state.status === 'signedOut';

  useEffect(() => {
    if (signedOut) dispatch({ type: 'clear' }); // FR-1.4
  }, [signedOut]);

  const value = useMemo(
    () => ({
      sellers,
      addSeller: (username: string) => dispatch({ type: 'add', username }),
      removeSeller: (username: string) => dispatch({ type: 'remove', username }),
    }),
    [sellers],
  );
  return <SellersContext.Provider value={value}>{children}</SellersContext.Provider>;
}

export function useSellers(): SellersValue {
  const v = useContext(SellersContext);
  if (!v) throw new Error('useSellers must be used inside SellersProvider');
  return v;
}
