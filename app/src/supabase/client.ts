import { createClient, SupabaseClient } from '@supabase/supabase-js';

import { config } from '../config';
import { perf } from '../perf/perf';

export interface ReleaseRow {
  id: number;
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
  // NFR-8.6: one timing per batch of up to 500 ids.
  const rpc: RpcFn = (fn, args) =>
    perf.time(`supabase ${fn} (${(args.ids as unknown[] | undefined)?.length ?? 0})`, 'fetch', async () => await supabase.rpc(fn, args));
  return createReleaseLookup({ rpc })(ids);
}

// Sync metadata (M2).

export interface DumpMeta {
  /** ISO date of the newest dump, e.g. "2026-12-01". */
  dumpDate: string;
  /** Releases above this id are newer than the dump (FR-3.3). */
  maxReleaseId: number;
}

export interface SupabaseTables {
  from(table: string): {
    select(columns: string): PromiseLike<{ data: unknown; error: { message: string } | null }> & {
      order(column: string, o: { ascending: boolean }): {
        limit(n: number): PromiseLike<{ data: unknown; error: { message: string } | null }>;
      };
    };
  };
}

/** The newest `dump_meta` row. */
export async function fetchDumpMeta(sb: SupabaseTables = getSupabase() as unknown as SupabaseTables): Promise<DumpMeta> {
  const { data, error } = await perf.time('supabase dump_meta', 'fetch', async () =>
    sb.from('dump_meta').select('dump_date, max_release_id').order('dump_date', { ascending: false }).limit(1),
  );
  if (error) throw new Error(error.message);
  const row = (data as { dump_date: string; max_release_id: number | string }[] | null)?.[0];
  if (!row) throw new Error('dump_meta is empty');
  return { dumpDate: row.dump_date, maxReleaseId: Number(row.max_release_id) };
}

/** The `styles` table: id to name. */
export async function fetchStyles(sb: SupabaseTables = getSupabase() as unknown as SupabaseTables) {
  const { data, error } = await perf.time('supabase styles', 'fetch', async () => sb.from('styles').select('id, name'));
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: number; name: string }[];
}
