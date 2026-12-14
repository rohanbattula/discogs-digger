import { createClient, SupabaseClient } from '@supabase/supabase-js';

import { config } from '../config';

export interface ReleaseRow {
  id: number;
  title: string;
  artists: string | null;
  year: number | null;
  country: string | null;
  labels: { name: string; catno: string }[];
  styles: number[];
  format_descriptions: string[];
  video_ids: string[];
  video_titles: string[];
  master_id: number | null;
}

export type RpcFn = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

export interface LookupOptions {
  rpc: RpcFn;
  chunkSize?: number;
  parallel?: number;
  retries?: number;
  backoffBaseMs?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

let client: SupabaseClient | null = null;

/** NFR-8.4: one shared client for the whole app. */
export function getSupabase(): SupabaseClient {
  if (!client) {
    client = createClient(config.supabaseUrl, config.supabasePublishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

/** `get_releases` takes up to 500 ids per call (M0 schema). */
export function createReleaseLookup(o: LookupOptions) {
  const chunkSize = o.chunkSize ?? 500;
  const parallel = o.parallel ?? 4;
  const retries = o.retries ?? 3;
  const base = o.backoffBaseMs ?? 500;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = o.random ?? Math.random;

  async function fetchChunk(ids: number[]): Promise<ReleaseRow[]> {
    for (let attempt = 0; ; attempt++) {
      let failure: unknown;
      try {
        const { data, error } = await o.rpc('get_releases', { ids });
        if (!error) return (data ?? []) as ReleaseRow[];
        failure = new Error(error.message);
      } catch (e) {
        failure = e;
      }
      if (attempt >= retries) throw failure;
      await sleep(base * 2 ** attempt * (0.5 + random() * 0.5)); // NFR-12
    }
  }

  return async function getReleases(ids: number[]): Promise<Map<number, ReleaseRow>> {
    const unique = [...new Set(ids)];
    const chunks: number[][] = [];
    for (let i = 0; i < unique.length; i += chunkSize) chunks.push(unique.slice(i, i + chunkSize));

    const out = new Map<number, ReleaseRow>();
    let next = 0;
    // Worker pool: at most `parallel` chunks in flight at once.
    const worker = async () => {
      while (next < chunks.length) {
        const rows = await fetchChunk(chunks[next++]);
        for (const row of rows) out.set(row.id, row);
      }
    };
    await Promise.all(Array.from({ length: Math.min(parallel, chunks.length) }, worker));
    return out;
  };
}

export function getReleases(ids: number[]): Promise<Map<number, ReleaseRow>> {
  const supabase = getSupabase();
  return createReleaseLookup({ rpc: (fn, args) => supabase.rpc(fn, args) })(ids);
}
