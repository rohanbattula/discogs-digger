import { buildAuthHeader, parseForm, pct, runOAuthFlow, SignInCancelled } from '../oauth';
import { authReducer, AuthState, initialAuthState } from '../state';

describe('buildAuthHeader', () => {
  it('signs with PLAINTEXT as consumer_secret&token_secret, percent-encoded', () => {
    const h = buildAuthHeader({
      consumerKey: 'key',
      consumerSecret: 'sec ret',
      token: 'tok',
      tokenSecret: 'ts/1',
      nonce: 'n1',
      timestamp: 1700000000,
    });
    expect(h).toContain('oauth_signature_method="PLAINTEXT"');
    expect(h).toContain('oauth_signature="sec%2520ret%26ts%252F1"');
    expect(h).toContain('oauth_token="tok"');
    expect(h).toContain('oauth_timestamp="1700000000"');
    expect(h.startsWith('OAuth ')).toBe(true);
  });

  it('uses an empty token secret before the user has one', () => {
    const h = buildAuthHeader({ consumerKey: 'k', consumerSecret: 's', callback: 'digger://oauth' });
    expect(h).toContain('oauth_signature="s%26"');
    expect(h).toContain('oauth_callback="digger%3A%2F%2Foauth"');
    expect(h).not.toContain('oauth_token');
  });

  it('encodes RFC 3986 reserved characters', () => {
    expect(pct("a!b'c(d)e*")).toBe('a%21b%27c%28d%29e%2A');
  });
});

describe('runOAuthFlow', () => {
  const base = { consumerKey: 'k', consumerSecret: 's' };

  it('runs request token, authorize, access token', async () => {
    const calls: string[] = [];
    const token = await runOAuthFlow({
      ...base,
      call: async (method, path, auth) => {
        calls.push(`${method} ${path}`);
        if (path.endsWith('request_token')) {
          expect(auth).toContain('oauth_callback="digger%3A%2F%2Foauth"');
          return 'oauth_token=rt&oauth_token_secret=rts&oauth_callback_confirmed=true';
        }
        expect(auth).toContain('oauth_token="rt"');
        expect(auth).toContain('oauth_verifier="ver"');
        expect(auth).toContain('oauth_signature="s%26rts"');
        return 'oauth_token=at&oauth_token_secret=ats';
      },
      openAuthSession: async (url, redirect) => {
        expect(url).toBe('https://www.discogs.com/oauth/authorize?oauth_token=rt');
        expect(redirect).toBe('digger://oauth');
        return { type: 'success', url: 'digger://oauth?oauth_token=rt&oauth_verifier=ver' };
      },
    });
    expect(token).toEqual({ token: 'at', tokenSecret: 'ats' });
    expect(calls).toEqual(['GET /oauth/request_token', 'POST /oauth/access_token']);
  });

  it('reports a dismissed or denied browser session as cancelled', async () => {
    const call = async () => 'oauth_token=rt&oauth_token_secret=rts';
    await expect(
      runOAuthFlow({ ...base, call, openAuthSession: async () => ({ type: 'cancel' }) }),
    ).rejects.toBeInstanceOf(SignInCancelled);
    await expect(
      runOAuthFlow({
        ...base,
        call,
        openAuthSession: async () => ({ type: 'success', url: 'digger://oauth?denied=rt' }),
      }),
    ).rejects.toBeInstanceOf(SignInCancelled);
  });

  it('parseForm decodes values', () => {
    expect(parseForm('a=1%2F2&b=x+y')).toEqual({ a: '1/2', b: 'x y' });
  });
});

describe('authReducer', () => {
  const signedIn: AuthState = { status: 'signedIn', username: 'rohan.digs' };

  it('moves through signing in to signed in', () => {
    let s = authReducer(initialAuthState, { type: 'signInStarted' });
    expect(s.status).toBe('signingIn');
    s = authReducer(s, { type: 'signedIn', username: 'rohan.digs' });
    expect(s).toEqual(signedIn);
  });

  it('keeps the username on 401 and shows the prompt', () => {
    const s = authReducer(signedIn, { type: 'expired' });
    expect(s).toEqual({ status: 'expired', username: 'rohan.digs', dismissed: false });
    expect(authReducer(s, { type: 'expiredDismissed' })).toMatchObject({ dismissed: true });
  });

  it('asks again on a new 401 after "Not now"', () => {
    const dismissed = authReducer(authReducer(signedIn, { type: 'expired' }), { type: 'expiredDismissed' });
    expect(authReducer(dismissed, { type: 'expired' })).toMatchObject({ status: 'expired', dismissed: false });
  });

  it('ignores a 401 left over from the old session while signing in again', () => {
    const again = authReducer(authReducer(signedIn, { type: 'expired' }), { type: 'signInStarted' });
    expect(authReducer(again, { type: 'expired' })).toBe(again);
  });

  it('keeps the username while re-signing in, and returns to expired if that fails', () => {
    const expired = authReducer(signedIn, { type: 'expired' });
    const again = authReducer(expired, { type: 'signInStarted' });
    expect(again).toEqual({ status: 'signingIn', username: 'rohan.digs' });
    expect(authReducer(again, { type: 'signInFailed' })).toMatchObject({
      status: 'expired',
      username: 'rohan.digs',
      dismissed: false,
    });
  });

  it('a failed first sign-in goes back to signed out', () => {
    const s = authReducer({ status: 'signingIn' }, { type: 'signInFailed', error: 'x' });
    expect(s).toEqual({ status: 'signedOut', error: 'x' });
  });

  it('ignores a 401 while signed out or in a first sign-in', () => {
    expect(authReducer(initialAuthState, { type: 'expired' })).toBe(initialAuthState);
    const first: AuthState = { status: 'signingIn' };
    expect(authReducer(first, { type: 'expired' })).toBe(first);
  });

  it('sign out clears everything', () => {
    expect(authReducer(signedIn, { type: 'signedOut' })).toEqual({ status: 'signedOut' });
  });
});
