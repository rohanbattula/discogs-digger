// The user's Discogs wantlist (FR-6.7): which releases are already wanted, and adding or removing one.

import type { DiscogsClient } from './client';

const KEY_PREFIX = 'wants.v1:';
/** The ids are refreshed from Discogs at most this often. */
export const WANTS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_PAGES = 50;

export interface WantsKv {
  getKv(key: string): Promise<string | null>;
  setKv(key: string, value: string): Promise<void>;
}

export interface WantIds {
  /** When Discogs was last asked, ms since epoch. */
  fetchedAt: number;
  ids: number[];
}

const keyFor = (username: string) => `${KEY_PREFIX}${username.toLowerCase()}`;

export function isFresh(w: WantIds, now: number): boolean {
  return now - w.fetchedAt < WANTS_MAX_AGE_MS && now >= w.fetchedAt;
}

export function parseWantIds(raw: string | null): WantIds | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<WantIds>;
    if (typeof v.fetchedAt !== 'number' || !Array.isArray(v.ids)) return null;
    return { fetchedAt: v.fetchedAt, ids: v.ids.filter((n): n is number => Number.isInteger(n)) };
  } catch {
    return null;
  }
}

interface WantsPage {
  pagination?: { pages?: number };
  wants?: { id?: number; basic_information?: { id?: number } }[];
}

/** GET /users/{username}/wants, every page, as release ids. */
export async function fetchWantIds(client: DiscogsClient, username: string, signal?: AbortSignal): Promise<number[]> {
  const ids: number[] = [];
  let pages = 1;
  for (let page = 1; page <= pages && page <= MAX_PAGES; page++) {
    const j = await client.getJson<WantsPage>(`/users/${encodeURIComponent(username)}/wants?per_page=100&page=${page}`, { signal });
    pages = j.pagination?.pages ?? 1;
    for (const w of j.wants ?? []) {
      const id = w.basic_information?.id ?? w.id;
      if (typeof id === 'number') ids.push(id);
    }
  }
  return ids;
}

/**
 * The user's wanted release ids: the stored copy while it is under a day
 * old, otherwise fresh from Discogs (stored again). When Discogs can't be
 * reached the stale copy is returned; with none, this throws.
 */
export async function loadWantIds(
  kv: WantsKv,
  client: DiscogsClient,
  username: string,
  now: number = Date.now(),
  signal?: AbortSignal,
): Promise<WantIds> {
  const stored = parseWantIds(await kv.getKv(keyFor(username)).catch(() => null));
  if (stored && isFresh(stored, now)) return stored;
  try {
    const fresh: WantIds = { fetchedAt: now, ids: await fetchWantIds(client, username, signal) };
    await kv.setKv(keyFor(username), JSON.stringify(fresh)).catch(() => {});
    return fresh;
  } catch (e) {
    if (stored) return stored;
    throw e;
  }
}

/** Keeps the stored ids in step after an add or remove, without touching their age. */
async function remember(kv: WantsKv, username: string, releaseId: number, wanted: boolean): Promise<void> {
  const stored = parseWantIds(await kv.getKv(keyFor(username)).catch(() => null));
  if (!stored) return;
  const ids = stored.ids.filter((id) => id !== releaseId);
  if (wanted) ids.push(releaseId);
  await kv.setKv(keyFor(username), JSON.stringify({ ...stored, ids })).catch(() => {});
}

/** PUT /users/{username}/wants/{release_id}. Adding twice is harmless. */
export async function addWant(kv: WantsKv, client: DiscogsClient, username: string, releaseId: number): Promise<void> {
  await client.request(`/users/${encodeURIComponent(username)}/wants/${releaseId}`, { method: 'PUT' });
  await remember(kv, username, releaseId, true);
}

/** DELETE /users/{username}/wants/{release_id}. */
export async function removeWant(kv: WantsKv, client: DiscogsClient, username: string, releaseId: number): Promise<void> {
  await client.request(`/users/${encodeURIComponent(username)}/wants/${releaseId}`, { method: 'DELETE' });
  await remember(kv, username, releaseId, false);
}
