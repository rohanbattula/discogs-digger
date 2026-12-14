import type { Store } from '../db/store';
import type { DumpMeta } from '../supabase/client';
import type { SyncMeta } from './engine';

const KEY = 'dump_meta';

export interface MetaSources {
  fetchDumpMeta(): Promise<DumpMeta>;
  fetchStyles(): Promise<{ id: number; name: string }[]>;
}

/**
 * Dump date, max release id and style names from Supabase, cached in SQLite.
 * Offline, the cached copy is used; with neither, this throws.
 */
export async function loadSyncMeta(store: Store, src: MetaSources): Promise<SyncMeta> {
  try {
    const [meta, styles] = await Promise.all([src.fetchDumpMeta(), src.fetchStyles()]);
    await store.setKv(KEY, JSON.stringify(meta));
    if (styles.length) await store.putStyles(styles);
    return { ...meta, styles: new Map(styles.map((s) => [s.id, s.name])) };
  } catch (e) {
    const cached = await store.getKv(KEY);
    if (!cached) throw e;
    const meta = JSON.parse(cached) as DumpMeta;
    const styles = await store.getStyles();
    return { ...meta, styles: new Map(styles.map((s) => [s.id, s.name])) };
  }
}
