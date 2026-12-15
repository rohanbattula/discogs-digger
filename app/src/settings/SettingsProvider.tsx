import Storage from 'expo-sqlite/kv-store';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';

import { loadSettings, saveSettings, Settings } from './settings';

interface SettingsValue {
  settings: Settings;
  /** Applies at once (optimistic, NFR-8.3) and persists. */
  update(patch: Partial<Settings>): void;
}

const SettingsContext = createContext<SettingsValue | null>(null);

const store = {
  getItem: (k: string) => Storage.getItemSync(k),
  setItem: (k: string, v: string) => Storage.setItemSync(k, v),
};

export function SettingsProvider({ children }: PropsWithChildren) {
  // The kv-store reads synchronously, so settings are right on the first render.
  const [settings, setSettings] = useState<Settings>(() => loadSettings(store));

  // The latest value lives in a ref so two quick taps both apply and the write
  // happens once per change, outside the state updater (which must stay pure).
  const latest = useRef(settings);
  const update = useCallback((patch: Partial<Settings>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setSettings(next);
    saveSettings(store, next);
  }, []);

  const value = useMemo(() => ({ settings, update }), [settings, update]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsValue {
  const v = useContext(SettingsContext);
  if (!v) throw new Error('useSettings must be used inside SettingsProvider');
  return v;
}
