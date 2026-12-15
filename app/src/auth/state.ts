export type AuthState =
  | { status: 'signedOut'; error?: string }
  | { status: 'signingIn'; username?: string }
  | { status: 'signedIn'; username: string }
  | { status: 'expired'; username: string; dismissed: boolean; error?: string };

export type AuthAction =
  | { type: 'signInStarted' }
  | { type: 'signedIn'; username: string }
  | { type: 'signInFailed'; error?: string }
  | { type: 'expired' }
  | { type: 'expiredDismissed' }
  | { type: 'signedOut' };

export const initialAuthState: AuthState = { status: 'signedOut' };

const usernameOf = (s: AuthState) => (s.status === 'signedOut' ? undefined : s.username);

export function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case 'signInStarted':
      // Keep the username when re-signing in so the current screen stays mounted (FR-1.5).
      return { status: 'signingIn', username: usernameOf(state) };
    case 'signedIn':
      return { status: 'signedIn', username: action.username };
    case 'signInFailed': {
      const username = usernameOf(state);
      return username
        ? { status: 'expired', username, dismissed: false, error: action.error }
        : { status: 'signedOut', error: action.error };
    }
    case 'expired': {
      const username = usernameOf(state);
      // A 401 during a first sign-in is a failed sign-in, not an expired session;
      // one during a re-sign-in is a leftover from the old session.
      if (username === undefined || state.status === 'signingIn') return state;
      // A new 401 after "Not now" asks again (FR-1.5).
      if (state.status === 'expired') return state.dismissed ? { ...state, dismissed: false } : state;
      return { status: 'expired', username, dismissed: false };
    }
    case 'expiredDismissed':
      return state.status === 'expired' ? { ...state, dismissed: true } : state;
    case 'signedOut':
      return { status: 'signedOut' };
  }
}
