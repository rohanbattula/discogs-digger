import { useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useState,
} from 'react';

import { config } from '../config';
import { createDiscogsClient, DiscogsClient, queue } from '../discogs/client';
import { AuthExpiredError } from '../discogs/queue';
import { fetchIdentity, runOAuthFlow, SignInCancelled } from './oauth';
import { getCredentials, setCredentials } from './session';
import { authReducer, AuthState, initialAuthState } from './state';
import { clearSession, loadSession, saveSession } from './storage';

interface AuthValue {
  state: AuthState;
  /** False until the stored session has been read. */
  ready: boolean;
  client: DiscogsClient;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  dismissExpired(): void;
}

/** A 401 this soon after "Not now" is a leftover of the same expiry, not a new ask. */
const REASK_AFTER_DISMISS_MS = 3000;
let lastDismissedAt = 0;
const dismissedRecently = () => Date.now() - lastDismissedAt < REASK_AFTER_DISMISS_MS;

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [state, dispatch] = useReducer(authReducer, initialAuthState);
  const [ready, setReady] = useState(false);
  const queryClient = useQueryClient();

  const client = useMemo(
    () =>
      createDiscogsClient({
        queue,
        consumerKey: config.discogsConsumerKey,
        consumerSecret: config.discogsConsumerSecret,
        getCredentials,
        onAuthExpired: () => {
          // Requests already in flight when "Not now" was tapped fail with the same 401.
          if (dismissedRecently()) return;
          dispatch({ type: 'expired' });
        },
      }),
    [],
  );

  // Restore the stored session, then confirm it in the background.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await loadSession();
      if (cancelled) return;
      if (stored) {
        setCredentials({ token: stored.token, tokenSecret: stored.tokenSecret });
        dispatch({ type: 'signedIn', username: stored.username ?? '' });
      }
      setReady(true);
      if (!stored) return;
      try {
        const username = await fetchIdentity(client);
        if (cancelled) return;
        dispatch({ type: 'signedIn', username });
        await saveSession({ ...stored, username });
      } catch {
        // 401 already moved us to expired; offline keeps the cached identity.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);

  const signIn = useCallback(async () => {
    dispatch({ type: 'signInStarted' });
    try {
      const got = await runOAuthFlow({
        consumerKey: config.discogsConsumerKey,
        consumerSecret: config.discogsConsumerSecret,
        call: async (method, path, authorization) =>
          (await client.request(path, { method, headers: { Authorization: authorization } })).text(),
        openAuthSession: (url, redirect) => WebBrowser.openAuthSessionAsync(url, redirect),
      });
      setCredentials(got);
      const username = await fetchIdentity(client);
      await saveSession({ ...got, username });
      dispatch({ type: 'signedIn', username });
    } catch (e) {
      const cancelled = e instanceof SignInCancelled;
      dispatch({
        type: 'signInFailed',
        error: cancelled || e instanceof AuthExpiredError ? undefined : 'Could not sign in. Try again.',
      });
    }
  }, [client]);

  const signOut = useCallback(async () => {
    setCredentials(null);
    await clearSession();
    queryClient.clear(); // FR-1.4: drop cached user data too
    dispatch({ type: 'signedOut' });
  }, [queryClient]);

  const dismissExpired = useCallback(() => {
    lastDismissedAt = Date.now();
    dispatch({ type: 'expiredDismissed' });
  }, []);

  const value = useMemo(
    () => ({ state, ready, client, signIn, signOut, dismissExpired }),
    [state, ready, client, signIn, signOut, dismissExpired],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
