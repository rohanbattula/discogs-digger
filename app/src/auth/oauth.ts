// Discogs OAuth 1.0a with the PLAINTEXT signature method (FR-1.1). Discogs
// accepts it over HTTPS: the signature is "consumer_secret&token_secret", so no
// crypto library is needed.
import type { DiscogsClient } from '../discogs/client';

export interface Credentials {
  token: string;
  tokenSecret: string;
}

export const CALLBACK_URL = 'digger://oauth';
const AUTHORIZE_URL = 'https://www.discogs.com/oauth/authorize';

/** RFC 3986 percent-encoding (encodeURIComponent leaves !'()* alone). */
export const pct = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

function nonce(): string {
  // Replay protection only; PLAINTEXT relies on HTTPS for secrecy.
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export interface AuthHeaderInput {
  consumerKey: string;
  consumerSecret: string;
  token?: string;
  tokenSecret?: string;
  callback?: string;
  verifier?: string;
  timestamp?: number;
  nonce?: string;
}

export function buildAuthHeader(i: AuthHeaderInput): string {
  const params: Record<string, string> = {
    oauth_consumer_key: i.consumerKey,
    oauth_nonce: i.nonce ?? nonce(),
    oauth_signature: `${pct(i.consumerSecret)}&${pct(i.tokenSecret ?? '')}`,
    oauth_signature_method: 'PLAINTEXT',
    oauth_timestamp: String(i.timestamp ?? Math.floor(Date.now() / 1000)),
  };
  if (i.token) params.oauth_token = i.token;
  if (i.callback) params.oauth_callback = i.callback;
  if (i.verifier) params.oauth_verifier = i.verifier;
  return (
    'OAuth ' +
    Object.entries(params)
      .map(([k, v]) => `${k}="${pct(v)}"`)
      .join(', ')
  );
}

export function parseForm(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of body.split('&')) {
    if (!pair) continue;
    const [k, v = ''] = pair.split('=');
    out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
  }
  return out;
}

export class SignInCancelled extends Error {
  constructor() {
    super('Sign in cancelled');
    this.name = 'SignInCancelled';
  }
}

export interface SignInDeps {
  consumerKey: string;
  consumerSecret: string;
  /** request_token and access_token go through the shared queue; resolves to the body. */
  call(method: 'GET' | 'POST', path: string, authorization: string): Promise<string>;
  /** WebBrowser.openAuthSessionAsync */
  openAuthSession(url: string, redirect: string): Promise<{ type: string; url?: string }>;
}

/** Runs the three-legged flow and returns the access token + secret. */
export async function runOAuthFlow(d: SignInDeps): Promise<Credentials> {
  const requestBody = await d.call(
    'GET',
    '/oauth/request_token',
    buildAuthHeader({ consumerKey: d.consumerKey, consumerSecret: d.consumerSecret, callback: CALLBACK_URL }),
  );
  const rt = parseForm(requestBody);
  if (!rt.oauth_token || !rt.oauth_token_secret) throw new Error('Discogs sign-in failed');

  const result = await d.openAuthSession(
    `${AUTHORIZE_URL}?oauth_token=${pct(rt.oauth_token)}`,
    CALLBACK_URL,
  );
  if (result.type !== 'success' || !result.url) throw new SignInCancelled();

  const query = result.url.split('?')[1]?.split('#')[0] ?? '';
  const cb = parseForm(query);
  if (!cb.oauth_verifier) throw new SignInCancelled(); // user denied access

  const accessBody = await d.call(
    'POST',
    '/oauth/access_token',
    buildAuthHeader({
      consumerKey: d.consumerKey,
      consumerSecret: d.consumerSecret,
      token: rt.oauth_token,
      tokenSecret: rt.oauth_token_secret,
      verifier: cb.oauth_verifier,
    }),
  );
  const at = parseForm(accessBody);
  if (!at.oauth_token || !at.oauth_token_secret) throw new Error('Discogs sign-in failed');
  return { token: at.oauth_token, tokenSecret: at.oauth_token_secret };
}

export async function fetchIdentity(client: DiscogsClient): Promise<string> {
  const me = await client.getJson<{ username: string }>('/oauth/identity');
  return me.username;
}
