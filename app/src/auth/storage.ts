import * as SecureStore from 'expo-secure-store';

import type { Credentials } from './oauth';

// FR-1.2 / NFR-21: tokens live only in secure storage.
const KEY = 'digger.discogs.session';

interface Stored extends Credentials {
  username?: string;
}

export async function loadSession(): Promise<Stored | null> {
  const raw = await SecureStore.getItemAsync(KEY);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Stored;
    return v.token && v.tokenSecret ? v : null;
  } catch {
    return null;
  }
}

export const saveSession = (s: Stored) => SecureStore.setItemAsync(KEY, JSON.stringify(s));
export const clearSession = () => SecureStore.deleteItemAsync(KEY);
