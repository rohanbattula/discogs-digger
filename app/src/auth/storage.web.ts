import type { Credentials } from './oauth';

// Web is only a dev preview (expo-secure-store has no web build). NFR-21 keeps
// tokens out of any persistent store, so on web the session lives in memory and
// is gone on reload.
interface Stored extends Credentials {
  username?: string;
}

let session: Stored | null = null;

export async function loadSession(): Promise<Stored | null> {
  return session;
}

export async function saveSession(s: Stored): Promise<void> {
  session = s;
}

export async function clearSession(): Promise<void> {
  session = null;
}
