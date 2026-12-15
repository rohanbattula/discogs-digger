import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { useAuth } from '../auth/AuthContext';
import { ObservableStore, openStore } from '../db';
import { colors } from '../theme/tokens';
import { createAppReleaseFiller, createAppSyncDeps } from '../sync/appDeps';
import type { ReleaseFiller } from '../sync/ensure';
import { SyncManager } from '../sync/manager';
import { SyncBanners } from './SyncBanners';

interface DataValue {
  store: ObservableStore;
  manager: SyncManager;
  filler: ReleaseFiller;
}

const DataContext = createContext<DataValue | null>(null);

/**
 * Opens digger.db and owns the sync manager. Children render once the
 * database is ready (it opens in a few milliseconds). Signing out wipes
 * everything on the phone (FR-1.4).
 */
export function SellersProvider({ children }: PropsWithChildren) {
  const { state, client, ready } = useAuth();
  const [store, setStore] = useState<ObservableStore | null>(null);
  // Until the saved sign-in has been read, `signedOut` is only the reducer's
  // starting value: clearing then would wipe a signed-in user's data.
  const signedOut = ready && state.status === 'signedOut';

  useEffect(() => {
    let alive = true;
    openStore().then((s) => alive && setStore(s));
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo<DataValue | null>(() => {
    if (!store) return null;
    return {
      store,
      manager: new SyncManager(() => createAppSyncDeps(store, client)),
      filler: createAppReleaseFiller(store, client),
    };
  }, [store, client]);

  useEffect(() => {
    if (!signedOut || !value) return;
    value.manager.cancelAll();
    void value.store.clearAll();
  }, [signedOut, value]);

  if (!value) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return (
    <DataContext.Provider value={value}>
      {children}
      <SyncBanners manager={value.manager} />
    </DataContext.Provider>
  );
}

export function useData(): DataValue {
  const v = useContext(DataContext);
  if (!v) throw new Error('Data hooks must be used inside SellersProvider');
  return v;
}
